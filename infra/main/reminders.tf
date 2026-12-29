# Every hour on the hour: the Lambda picks the devices whose local time is 9, 14 or 19.
resource "aws_cloudwatch_event_rule" "reminders" {
  name                = "${var.project}-reminders"
  schedule_expression = "cron(0 * * * ? *)"
}

resource "aws_cloudwatch_event_target" "reminders" {
  rule  = aws_cloudwatch_event_rule.reminders.name
  arn   = aws_lambda_function.api.arn
  input = jsonencode({ job = "reminders" })
}

resource "aws_lambda_permission" "reminders" {
  statement_id  = "AllowReminders"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.reminders.arn
}
