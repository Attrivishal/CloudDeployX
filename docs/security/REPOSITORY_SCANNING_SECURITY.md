# Repository Scanning Security Model

## Mandatory Controls
1. **SSRF Prevention**: `parseGithubRepoUrl()` strictly allowlists `https://github.com/<owner>/<repo>` and `<owner>/<repo>` slugs. `http://`, `git@`, `ssh://`, `file://`, and non-GitHub hosts are rejected.
2. **No Untrusted Code Execution**: Repository scripts and tests are never executed on the API host. `terraform apply` is never executed.
3. **Secret Isolation & Redaction**: Child validator processes run with a minimal `SAFE_ENV` (`PATH`, `HOME`, `NO_COLOR`). Hardcoded secrets and Kubernetes `Secret` manifests are always redacted in output.
4. **Symlink & Traversal Guards**: `walkRepository()` skips symbolic links and verifies resolved paths stay strictly inside the cloned root.
5. **Resource Limits & Cleanup**: Shallow single-branch clones with `30s` timeout, `MAX_FILES = 2000`, `MAX_FILE_BYTES = 256 KB`, and guaranteed `finally` temp-dir deletion.
6. **Authentication & Ownership**: All `/api/v1/repositories/*` routes require a valid Bearer token (`401`) and enforce candidate ownership (`403`).
