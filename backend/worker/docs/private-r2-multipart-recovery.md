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
