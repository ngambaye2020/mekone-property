variable "project" {
  type    = string
  default = "mekone-property"
}

variable "region" {
  type    = string
  default = "us-east-2"
}

variable "stage" {
  type = string
  validation {
    condition     = contains(["dev", "prod"], var.stage)
    error_message = "The stage must be dev or prod."
  }
}

variable "permissions_boundary_arn" {
  type        = string
  description = "From the bootstrap stack. Caps what any role in this stage can do."
}

variable "payment_provider" {
  type        = string
  default     = "mock"
  description = "mock, or stripe for Stripe test mode. Run scripts/set-stripe-keys.sh before you switch."
  validation {
    condition     = contains(["mock", "stripe"], var.payment_provider)
    error_message = "The payment provider must be mock or stripe."
  }
}

variable "log_retention_days" {
  type    = number
  default = 14
}

variable "alarm_email" {
  type        = string
  default     = ""
  description = "Where alarms go. Leave empty for no email. AWS sends a confirmation link first."
}

variable "allow_destroy" {
  type        = bool
  default     = false
  description = "Only scripts/teardown.sh sets this. It turns off the deletion protection in prod."
}
