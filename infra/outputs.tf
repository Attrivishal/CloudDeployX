# Exposes the live HTTPS URL, ARN, and status after `terraform apply` finishes.
output "service_url" {
  description = "Public HTTPS URL of the CloudDeployX service"
  value       = "https://${aws_apprunner_service.clouddeployx.service_url}"
}

output "service_arn" {
  description = "ARN of the AWS App Runner service"
  value       = aws_apprunner_service.clouddeployx.arn
}

output "service_status" {
  description = "Current status of the AWS App Runner service"
  value       = aws_apprunner_service.clouddeployx.status
}
