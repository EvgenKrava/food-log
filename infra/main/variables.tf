variable "region" {
  type    = string
  default = "us-east-1"
}
variable "aws_profile" {
  type    = string
  default = "yevhenii"
}
variable "project" {
  type    = string
  default = "foodlog"
}
variable "zone_name" {
  type    = string
  default = "onlytools.click"
}
variable "web_domain" {
  type    = string
  default = "foodlog.onlytools.click"
}
variable "lambda_runtime" {
  description = "nodejs24.x until nodejs26.x is GA."
  type        = string
  default     = "nodejs24.x"
}


variable "scan_limit_global" {
  description = "AI label scans the whole service may run per UTC day (caps the Bedrock bill)."
  type        = number
  default     = 300
}

variable "payments_enabled" {
  description = "false while payments are paused: Free/Plus limits are not enforced (AI scans keep an abuse cap) and Plus is not offered."
  type        = bool
  default     = false
}

variable "assistant_model" {
  description = "Bedrock model id or inference profile of the assistant chat; it must support tools in Converse."
  type        = string
  default     = "deepseek.v3.2"
}

variable "photo_model" {
  description = "Bedrock model id or inference profile that reads label and plate photos; it must accept images in Converse."
  type        = string
  default     = "qwen.qwen3-vl-235b-a22b"
}
