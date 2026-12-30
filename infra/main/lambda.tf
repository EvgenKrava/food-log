data "archive_file" "api" {
  type        = "zip"
  source_dir  = "${path.module}/../../apps/api/dist/api"
  output_path = "${path.module}/.build/api.zip"
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/lambda/${var.project}-api"
  retention_in_days = 14
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "api" {
  name               = "${var.project}-api"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

data "aws_iam_policy_document" "api" {
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.api.arn}:*"]
  }
  statement {
    actions = [
      "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem",
      "dynamodb:Query", "dynamodb:BatchWriteItem", "dynamodb:BatchGetItem",
    ]
    resources = [aws_dynamodb_table.main.arn, "${aws_dynamodb_table.main.arn}/index/*"]
  }
  # Free/Plus limits published by the payments service.
  statement {
    actions   = ["ssm:GetParameter"]
    resources = ["arn:aws:ssm:${var.region}:${local.account_id}:parameter/onlytools/plans/limits"]
  }
  # Push (VAPID) keys, created once by scripts/ensure-push-keys.mjs.
  statement {
    actions   = ["ssm:GetParameter"]
    resources = ["arn:aws:ssm:${var.region}:${local.account_id}:parameter${local.push_keys_param}"]
  }
  # Google Health client and vault key, written once by scripts/set-google-health.mjs.
  statement {
    actions   = ["ssm:GetParameter"]
    resources = ["arn:aws:ssm:${var.region}:${local.account_id}:parameter${local.google_health_param}"]
  }
  # Item photos: presigned uploads to uploads/, copied to photos/ on attach.
  statement {
    actions   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.photos.arn}/uploads/*", "${aws_s3_bucket.photos.arn}/photos/*"]
  }
  statement {
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.photos.arn]
    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = ["uploads/*", "photos/*"]
    }
  }
  # Label and plate photos: exactly the chosen model, as for the assistant below.
  statement {
    actions = ["bedrock:InvokeModel"]
    resources = [
      "arn:aws:bedrock:*::foundation-model/${replace(var.photo_model, "/^(global|us|eu|apac)\\./", "")}",
      "arn:aws:bedrock:*:${local.account_id}:inference-profile/${var.photo_model}",
    ]
  }
  # The assistant chat: exactly the chosen model, called directly or through its inference profile.
  statement {
    actions = ["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"]
    resources = [
      "arn:aws:bedrock:*::foundation-model/${replace(var.assistant_model, "/^(global|us|eu|apac)\\./", "")}",
      "arn:aws:bedrock:*:${local.account_id}:inference-profile/${var.assistant_model}",
    ]
  }
}

# The assistant answers in a background call of this same function.
resource "aws_iam_role_policy" "api_self_invoke" {
  name = "self-invoke"
  role = aws_iam_role.api.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "lambda:InvokeFunction"
      Resource = "arn:aws:lambda:${var.region}:${local.account_id}:function:${var.project}-api"
    }]
  })
}

resource "aws_iam_role_policy" "api" {
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api.json
}

resource "aws_lambda_function" "api" {
  function_name    = "${var.project}-api"
  role             = aws_iam_role.api.arn
  handler          = "index.handler"
  runtime          = var.lambda_runtime
  architectures    = ["arm64"]
  filename         = data.archive_file.api.output_path
  source_code_hash = data.archive_file.api.output_base64sha256
  # Background answers of the assistant take up to 100 s. API Gateway still caps a request at 30 s.
  timeout     = 120
  memory_size = 512
  environment {
    variables = {
      TABLE_NAME        = aws_dynamodb_table.main.name
      SCAN_LIMIT_GLOBAL = tostring(var.scan_limit_global)
      PAYMENTS_ENABLED  = tostring(var.payments_enabled)
      PHOTO_BUCKET      = aws_s3_bucket.photos.bucket
      PUBLIC_URL        = local.app_url
      PUSH_KEYS_PARAM   = local.push_keys_param
      ASSISTANT_MODEL   = var.assistant_model
      GOOGLE_HEALTH_PARAM = local.google_health_param
      LABEL_MODEL       = var.photo_model
    }
  }
  depends_on = [aws_cloudwatch_log_group.api]
}
