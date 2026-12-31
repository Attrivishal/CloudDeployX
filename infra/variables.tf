# Input variables allow reusing the same Terraform configuration across dev and prod environments.
variable "aws_region" {
  description = "AWS region to deploy CloudDeployX"
  type        = string
  default     = "us-east-1"
}

variable "app_name" {
  description = "Application name prefix"
  type        = string
  default     = "clouddeployx"
}

variable "environment" {
  description = "Deployment environment (dev or prod)"
  type        = string
  default     = "dev"
}

variable "image_identifier" {
  description = "Container image URI (Docker Hub public or AWS ECR)"
  type        = string
}

variable "image_repository_type" {
  description = "Repository type: ECR_PUBLIC or ECR"
  type        = string
  default     = "ECR_PUBLIC"
}

variable "port" {
  description = "Container listening port"
  type        = string
  default     = "3000"
}

variable "cpu" {
  description = "App Runner vCPU allocation (e.g. '1024' = 1 vCPU)"
  type        = string
  default     = "1024"
}

variable "memory" {
  description = "App Runner memory allocation in MB (e.g. '2048' = 2 GB)"
  type        = string
  default     = "2048"
}
