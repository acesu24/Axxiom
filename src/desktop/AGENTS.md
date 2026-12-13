# Desktop process boundary

Keep process spawning, session storage, and provider orchestration in privileged code. Expose narrow methods from a sandboxed, isolated preload. Validate arguments and sender identity in main, and avoid granting additional origins access to the bridge.

Keep executable selection and static argument construction under app control. Use user-level AGY authentication through the official binary. Avoid logging prompts, credentials, or raw provider stderr by default.

Exercise cancellation, timeout, invalid input, restart, loading failure, and navigation behavior in the actual Electron process when touching these boundaries.
