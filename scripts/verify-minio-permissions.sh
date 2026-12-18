#!/usr/bin/env bash
set -euo pipefail

# Verifies least-privilege MinIO/S3 permissions against a running local Docker MinIO service:
# 1. App user CAN upload, read, and delete objects inside S3_BUCKET.
# 2. App user CANNOT run MinIO admin commands (asserts explicit Access Denied).
# 3. App user CANNOT list, read, write, delete, or create another bucket (asserts explicit Access Denied,
#    and verifies via root_admin that the unauthorized bucket was NOT created).
# Cleanup strictly removes ONLY the unique probe object and probe bucket created by this run.

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

: "${MINIO_ROOT_USER:?Set MINIO_ROOT_USER in .env}"
: "${MINIO_ROOT_PASSWORD:?Set MINIO_ROOT_PASSWORD in .env}"
: "${S3_ACCESS_KEY_ID:?Set S3_ACCESS_KEY_ID in .env}"
: "${S3_SECRET_ACCESS_KEY:?Set S3_SECRET_ACCESS_KEY in .env}"
S3_BUCKET="${S3_BUCKET:-isp-documents}"

if [ "${S3_ACCESS_KEY_ID}" = "${MINIO_ROOT_USER}" ]; then
  echo "ERROR: S3_ACCESS_KEY_ID must NOT equal MINIO_ROOT_USER." >&2
  exit 1
fi

RUN_ID="$(date +%s)-$$"

docker compose run --rm --no-deps -T \
  -e MINIO_ROOT_USER="${MINIO_ROOT_USER}" \
  -e MINIO_ROOT_PASSWORD="${MINIO_ROOT_PASSWORD}" \
  -e S3_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID}" \
  -e S3_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY}" \
  -e S3_BUCKET="${S3_BUCKET}" \
  -e RUN_ID="${RUN_ID}" \
  --entrypoint /bin/sh \
  minio-init -c '
    set -eu
    PROBE_BUCKET="isp-forbidden-probe-${RUN_ID}"
    PROBE_CREATE_BUCKET="isp-forbidden-create-${RUN_ID}"
    PROBE_FILE=".perm-check-${RUN_ID}.txt"
    CREATED_PROBE_OBJECT=0
    CREATED_PROBE_BUCKET=0

    cleanup() {
      if [ "${CREATED_PROBE_OBJECT}" -eq 1 ]; then
        mc rm --force "root_admin/${S3_BUCKET}/${PROBE_FILE}" >/dev/null 2>&1 || true
      fi
      if [ "${CREATED_PROBE_BUCKET}" -eq 1 ]; then
        mc rb --force "root_admin/${PROBE_BUCKET}" >/dev/null 2>&1 || true
      fi
    }
    trap cleanup EXIT

    assert_access_denied() {
      label="$1"
      shift
      cmd_exit=0
      cmd_out="$("$@" 2>&1)" || cmd_exit=$?
      if [ "${cmd_exit}" -eq 0 ]; then
        echo "ERROR: Security violation — ${label} unexpectedly succeeded." >&2
        exit 1
      fi
      if ! printf "%s\n" "${cmd_out}" | grep -qiE "access denied|forbidden|not authorized"; then
        echo "ERROR: ${label} failed for an unexpected reason (not AccessDenied): ${cmd_out}" >&2
        exit 1
      fi
    }

    assert_pipe_denied() {
      label="$1"
      target="$2"
      cmd_exit=0
      cmd_out="$(printf "denied" | mc pipe "${target}" 2>&1)" || cmd_exit=$?
      if [ "${cmd_exit}" -eq 0 ]; then
        echo "ERROR: Security violation — ${label} unexpectedly succeeded." >&2
        exit 1
      fi
      if ! printf "%s\n" "${cmd_out}" | grep -qiE "access denied|forbidden|not authorized"; then
        echo "ERROR: ${label} failed for an unexpected reason (not AccessDenied): ${cmd_out}" >&2
        exit 1
      fi
    }

    mc alias set root_admin http://minio:9000 "${MINIO_ROOT_USER}" "${MINIO_ROOT_PASSWORD}" >/dev/null
    mc alias set app_user http://minio:9000 "${S3_ACCESS_KEY_ID}" "${S3_SECRET_ACCESS_KEY}" >/dev/null

    # Pre-flight collision guards: abort if any probe resource name already exists
    if mc ls "root_admin/${PROBE_BUCKET}" >/dev/null 2>&1; then
      echo "ERROR: Probe bucket '${PROBE_BUCKET}' already exists; aborting without modifying it." >&2
      exit 1
    fi
    if mc ls "root_admin/${PROBE_CREATE_BUCKET}" >/dev/null 2>&1; then
      echo "ERROR: Probe create-bucket '${PROBE_CREATE_BUCKET}' already exists; aborting without modifying it." >&2
      exit 1
    fi
    if mc stat "root_admin/${S3_BUCKET}/${PROBE_FILE}" >/dev/null 2>&1; then
      echo "ERROR: Probe file '${PROBE_FILE}' already exists; aborting without modifying it." >&2
      exit 1
    fi

    # 1. Positive tests inside allowed bucket
    CREATED_PROBE_OBJECT=1
    printf "isp-s3-perm-check" | mc pipe "app_user/${S3_BUCKET}/${PROBE_FILE}" >/dev/null
    ACTUAL="$(mc cat "app_user/${S3_BUCKET}/${PROBE_FILE}")"
    if [ "${ACTUAL}" != "isp-s3-perm-check" ]; then
      echo "ERROR: Object read content mismatch." >&2
      exit 1
    fi
    mc rm "app_user/${S3_BUCKET}/${PROBE_FILE}" >/dev/null
    CREATED_PROBE_OBJECT=0
    if mc stat "app_user/${S3_BUCKET}/${PROBE_FILE}" >/dev/null 2>&1; then
      echo "ERROR: Deleted test object still exists." >&2
      exit 1
    fi
    echo "PASS: App user can upload, read, and delete inside ${S3_BUCKET}."

    # 2. Negative tests: admin operations must be explicitly denied
    assert_access_denied "mc admin info" mc admin info app_user
    assert_access_denied "mc admin user ls" mc admin user ls app_user
    echo "PASS: MinIO admin operations are explicitly denied (AccessDenied) for app user."

    # 3. Negative tests: cross-bucket access and bucket creation must be explicitly denied
    mc mb "root_admin/${PROBE_BUCKET}" >/dev/null
    CREATED_PROBE_BUCKET=1
    printf "secret-other-bucket" | mc pipe "root_admin/${PROBE_BUCKET}/secret.txt" >/dev/null
    mc stat "root_admin/${PROBE_BUCKET}/secret.txt" >/dev/null

    assert_access_denied "mc ls other bucket" mc ls "app_user/${PROBE_BUCKET}"
    assert_access_denied "mc cat other bucket" mc cat "app_user/${PROBE_BUCKET}/secret.txt"
    assert_pipe_denied "mc pipe other bucket" "app_user/${PROBE_BUCKET}/deny.txt"
    assert_access_denied "mc rm other bucket" mc rm "app_user/${PROBE_BUCKET}/secret.txt"
    assert_access_denied "mc mb unauthorized bucket" mc mb "app_user/${PROBE_CREATE_BUCKET}"

    # Verify via root_admin that the unauthorized bucket was NOT created and probe secret object is intact
    if mc ls "root_admin/${PROBE_CREATE_BUCKET}" >/dev/null 2>&1; then
      echo "ERROR: Security violation — unauthorized bucket '${PROBE_CREATE_BUCKET}' exists despite mc mb denial." >&2
      exit 1
    fi
    mc stat "root_admin/${PROBE_BUCKET}/secret.txt" >/dev/null
    echo "PASS: Cross-bucket read/write/delete and bucket creation are explicitly denied and verified via admin."
  '
