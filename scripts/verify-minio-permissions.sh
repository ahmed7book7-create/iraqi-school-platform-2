#!/usr/bin/env bash
set -euo pipefail

# Verifies least-privilege MinIO/S3 permissions against a running local Docker MinIO service:
# 1. App user CAN upload, read, and delete objects inside S3_BUCKET.
# 2. App user CANNOT run MinIO admin commands.
# 3. App user CANNOT list, write to, or create any other bucket.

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

docker compose run --rm --no-deps -T \
  -e MINIO_ROOT_USER="${MINIO_ROOT_USER}" \
  -e MINIO_ROOT_PASSWORD="${MINIO_ROOT_PASSWORD}" \
  -e S3_ACCESS_KEY_ID="${S3_ACCESS_KEY_ID}" \
  -e S3_SECRET_ACCESS_KEY="${S3_SECRET_ACCESS_KEY}" \
  -e S3_BUCKET="${S3_BUCKET}" \
  --entrypoint /bin/sh \
  minio-init -c '
    set -eu
    PROBE_BUCKET="isp-forbidden-probe-$$"
    PROBE_FILE=".perm-check-$$.txt"

    cleanup() {
      mc rm --force "root_admin/${S3_BUCKET}/${PROBE_FILE}" >/dev/null 2>&1 || true
      mc rb --force "root_admin/${PROBE_BUCKET}" >/dev/null 2>&1 || true
    }
    trap cleanup EXIT

    mc alias set root_admin http://minio:9000 "${MINIO_ROOT_USER}" "${MINIO_ROOT_PASSWORD}" >/dev/null
    mc alias set app_user http://minio:9000 "${S3_ACCESS_KEY_ID}" "${S3_SECRET_ACCESS_KEY}" >/dev/null

    # 1. Positive tests inside allowed bucket
    printf "isp-s3-perm-check" | mc pipe "app_user/${S3_BUCKET}/${PROBE_FILE}" >/dev/null
    ACTUAL="$(mc cat "app_user/${S3_BUCKET}/${PROBE_FILE}")"
    if [ "${ACTUAL}" != "isp-s3-perm-check" ]; then
      echo "ERROR: Object read content mismatch." >&2
      exit 1
    fi
    mc rm "app_user/${S3_BUCKET}/${PROBE_FILE}" >/dev/null
    if mc stat "app_user/${S3_BUCKET}/${PROBE_FILE}" >/dev/null 2>&1; then
      echo "ERROR: Deleted test object still exists." >&2
      exit 1
    fi
    echo "PASS: App user can upload, read, and delete inside ${S3_BUCKET}."

    # 2. Negative tests: admin operations must be denied
    if mc admin info app_user >/dev/null 2>&1; then
      echo "ERROR: Security violation — app user accessed mc admin info." >&2
      exit 1
    fi
    if mc admin user ls app_user >/dev/null 2>&1; then
      echo "ERROR: Security violation — app user listed MinIO users." >&2
      exit 1
    fi
    echo "PASS: MinIO admin operations are denied for app user."

    # 3. Negative tests: access to another bucket or creating buckets must be denied
    mc mb "root_admin/${PROBE_BUCKET}" >/dev/null
    printf "secret-other-bucket" | mc pipe "root_admin/${PROBE_BUCKET}/secret.txt" >/dev/null

    if mc ls "app_user/${PROBE_BUCKET}" >/dev/null 2>&1; then
      echo "ERROR: Security violation — app user listed another bucket." >&2
      exit 1
    fi
    if mc cat "app_user/${PROBE_BUCKET}/secret.txt" >/dev/null 2>&1; then
      echo "ERROR: Security violation — app user read from another bucket." >&2
      exit 1
    fi
    if printf "denied" | mc pipe "app_user/${PROBE_BUCKET}/deny.txt" >/dev/null 2>&1; then
      echo "ERROR: Security violation — app user wrote to another bucket." >&2
      exit 1
    fi
    if mc mb "app_user/${PROBE_BUCKET}-create" >/dev/null 2>&1; then
      echo "ERROR: Security violation — app user created a new bucket." >&2
      exit 1
    fi
    echo "PASS: Cross-bucket access and bucket creation are denied for app user."
  '
