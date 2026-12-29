output "site_url" {
  value = local.site_url
}
output "web_bucket" {
  value = aws_s3_bucket.web.id
}
output "distribution_id" {
  value = aws_cloudfront_distribution.web.id
}
output "user_pool_id" {
  value = aws_cognito_user_pool.main.id
}
output "web_config" {
  description = "Becomes /config.json on the site. Nothing in it is secret."
  value = jsonencode({
    auth      = "cognito"
    authority = "https://cognito-idp.${var.region}.amazonaws.com/${aws_cognito_user_pool.main.id}"
    clientId  = aws_cognito_user_pool_client.web.id
    domain    = local.auth_domain
  })
}
