# Implementation Plan: Ultra-Resilient Large File Upload Pipeline

This plan details the implementation of advanced best practices for large file uploads on the DropMidia web app, ensuring that huge files (such as 10GB, 24GB, or even larger) do not crash the browser tab or fail due to network hiccups.

---

## The Issues: Why did it fail?

Looking at the new errors:
1. **Low Chunk Size (1MB)**: The frontend previously split files into **1MB** chunks. For a 24GB file, this requires **24,000 HTTP requests**. Making 24,000 separate TCP/HTTP handshakes dramatically increases the mathematical cumulative chance of at least one request failing multiple times.
2. **Aggressive Hashing Crash**: The frontend attempted `file.arrayBuffer()` to compute a SHA-256 hash. For files larger than 2GB, loading the entire file into the browser's RAM instantly overflows the browser tab memory pool and crashes or freezes the page.
3. **Rigid Retry Limit**: The uploader only retried chunk uploads **3 times** with a flat **1-second** wait time, which is insufficient for temporary Wi-Fi drops, ISP routing changes, or server garbage collection pauses.
4. **Standard Socket Timeouts**: Uploading large chunks on slow connections can trigger default HTTP timeouts, aborting the active request.

---

## Proposed Changes

### Frontend Components

#### [MODIFY] [api.ts](file:///g:/dropmidia/frontend/lib/api.ts)
Disable timeout specifically on chunk upload requests by passing `{ timeout: 0 }` to Axios in `filesApi.sendChunk`.

#### [MODIFY] [uploader.ts](file:///g:/dropmidia/frontend/lib/uploader.ts)
We will refactor the upload pipeline to follow these industry-standard large-file upload best practices:
1. **Dynamic Browser-Safe Hashing**: Only calculate SHA-256 hashes for files **150MB or smaller**. For files larger than 150MB, skip the client-side hash calculation completely, avoiding page freezes and tab crashes.
2. **Optimize Chunk Size to 5MB**: Increase the chunk size from 1MB to **5MB** (matching the Go agent CLI). This reduces the total number of HTTP requests by **80%**, drastically speeding up uploads and lowering the probability of failure.
3. **Exponential Backoff and Jitter (10 Retries)**:
   - Increase the retry count from 3 to **10 attempts** per chunk.
   - Implement an exponential backoff formula: `delay = Math.min(1000 * Math.pow(1.5, attempt), 10000)`.
   - Log warning states in the console so that the developer/user can see that the system is actively holding, waiting, and auto-recovering rather than failing.

---

## Verification Plan

### Automated / Manual Verification
1. **Verify Frontend Compilation**: Run the Next.js production build compiler (`npm run build`) to ensure all TypeScript typings pass.
2. **Verify Large Upload Resiliency**:
   - Upload a very large file.
   - Unplug/disconnect the network for 5 seconds during the upload, then reconnect it.
   - Verify that the console logs warnings and successfully retries with backoff, resuming the upload dynamically without aborting.
   - Verify the browser tab memory usage remains low and stable.
