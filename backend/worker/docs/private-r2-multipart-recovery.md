# Private R2 multipart recovery

## Scope

The multipart recovery worker resumes durable D1 sessions for property images and original property videos. It does not delete completed objects, property media, original videos, or generated reels. Generated-reel publication lifecycle remains separate and publication-aware.

## Recovery decisions

- An expired `UPLOADING` session and a user-requested `ABORTING` session are eligible for R2 abort only after every active D1 part-upload claim lease has expired.
- A `FAILED` session is recoverable only when D1 contains an explicit `recoveryAction` of `COMPLETE` or `ABORT`. The worker never infers an operation from `FAILED` alone.
- `COMPLETING` and `ABORTING` sessions resume their already-selected operation.
- Completion validates the contiguous D1 part receipt set and exact declared byte total, checks R2 with HEAD, completes the multipart upload only if the object is not already present, then verifies final size and content type before the atomic D1 media/intent/session commit.
- Abort marks D1 `ABORTED` only after R2 confirms abort. Failures retain a sanitized error code and retry after backoff.
- D1 leases prevent concurrent recovery workers from acting on the same session. Expired leases can be reclaimed after a crash.

## Execution controls

The Worker cron trigger is already configured at one-minute intervals for other scheduled work. Multipart recovery is separately gated and is **off by default**.

To opt in after staging acceptance, provision the private `R2_MEDIA_BUCKET` binding and set the non-secret Worker variable:

```text
PROPERTY_MEDIA_MULTIPART_RECOVERY_ENABLED=true
```

Without both the explicit flag and R2 binding, the scheduled handler does not claim or mutate multipart sessions. Do not enable this flag in production until the staging D1/R2 binding, bucket permissions, retention policy, and recovery tests are accepted.

Each invocation processes at most 10 sessions by default (hard cap 25), uses a two-minute lease, and schedules a five-minute retry after an operation failure. Tune only after observing staging behavior. The Worker never needs public object URLs.

## Validation

Worker Prototype CI exercises recovery using synthetic R2 and isolated local D1 only. No real R2 account is accessed by those tests. Enabling the scheduled path is a separate operational decision and is not part of CI.

## Staging R2 configuration preflight

The Worker uses two interfaces to the same property-media bucket:

1. The native `R2_MEDIA_BUCKET` binding for multipart create/upload/complete/abort and object HEAD.
2. The S3-compatible settings `R2_S3_ENDPOINT`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` for short-lived signed GET/PUT URLs used by authorized property-media routes.

The native binding's bucket and `R2_BUCKET_NAME` must refer to the **same staging bucket**. The preflight cannot prove this equality from a Worker binding; verify it in the Cloudflare dashboard before acceptance. Do not commit bucket names or credentials.

Required staging configuration:
- Bind the staging property-media R2 bucket as `R2_MEDIA_BUCKET`.
- Set `R2_S3_ENDPOINT` to the account's HTTPS S3 API origin.
- Set `R2_BUCKET_NAME` to the exact same bucket bound above.
- Store `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` as Worker secrets with least-privilege access to that bucket.
- Keep `PROPERTY_MEDIA_MULTIPART_RECOVERY_ENABLED=false` for the first validation pass.

The pure readiness preflight checks only configuration shape. It makes no R2 requests and never returns credential values. A green preflight is necessary but not sufficient: staging acceptance must still verify that signed URLs work, the binding points to the same bucket, object reads remain private, and the actual Cloudflare zone request-body cap exceeds the 5 MiB multipart part size. Do not assume the upload cap; verify the staging zone setting.

## Staging acceptance sequence

1. Configure the binding and signing secrets in the staging Worker only; do not change production.
2. Run the Worker preflight and confirm `privateMediaReady=true` with recovery still disabled.
3. Using a dedicated staging test property and non-sensitive test media, validate initiation, one complete multipart upload, owner-only private read, public visibility only after the listing is published, and rejection of a different owner's access.
4. Confirm a signed GET URL expires within the configured five-minute window and no permanent public R2 object URL is returned.
5. Exercise interrupted upload recovery in staging with recovery still disabled first; inspect D1 state and confirm no object is deleted.
6. Only after explicit acceptance, enable recovery for staging and test expiry/abort and completion retry. Keep production disabled pending a separate approval.

The repository does not contain a confirmed staging bucket name. Do not add an R2 binding with a guessed name or enable recovery before the user supplies/configures the real staging bucket.
