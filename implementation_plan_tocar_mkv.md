# Implementation Plan: Real-Time `.mkv` Video Transcoding

This plan details the implementation of real-time on-the-fly transcoding/remuxing for `.mkv` (Matroska) files into standard web-compatible fragmented `video/mp4` (H.264/AAC) format. This allows `.mkv` files to be streamed and played natively by any web browser inside the DropMidia preview panel, with instant-playback optimizations and strict lifecycle/process cleanup.

---

## User Review Required

> [!IMPORTANT]
> **Key Implementation Details:**
> 1. **Zero-Setup Static Binaries**: We will install `@ffmpeg-installer/ffmpeg` in the `/backend` folder. This automatically installs the appropriate static `ffmpeg` executable for Windows, removing the need to manually install FFmpeg on the server or set Windows Environment PATH variables.
> 2. **On-the-Fly Transcoding**: When a `.mkv` file is previewed, the backend will spawn a lightweight `ffmpeg` process, transcode the video stream to H.264 (AAC audio), and stream it directly to the browser as a fragmented MP4 (`frag_keyframe+empty_moov`). Playback starts in fractions of a second.
> 3. **Strict Resource Control**: We will register a listener on the HTTP response close event (`res.on('close')`) to immediately terminate the backend `ffmpeg` process when the user closes the preview panel or navigates away. This prevents CPU leaks on the server.

---

## Proposed Changes

### Backend Changes

#### [MODIFY] [package.json](file:///g:/dropmidia/backend/package.json)
Add the required dependencies for ffmpeg static binaries and fluent-ffmpeg wrapper:
*   `fluent-ffmpeg`: Wrapper to program and control ffmpeg processes.
*   `@ffmpeg-installer/ffmpeg`: Static binaries for cross-platform zero-config setup.
*   `@types/fluent-ffmpeg` (as devDependency): TypeScript typings.

#### [MODIFY] [files.controller.ts](file:///g:/dropmidia/backend/src/files/files.controller.ts)
*   Import `fluent-ffmpeg` and `@ffmpeg-installer/ffmpeg` and configure the ffmpeg path.
*   Update `MIME` mapping to classify `.mkv` as `video/mp4` (since it transcodes on the fly to mp4).
*   Add a transcoding pipeline block inside the `@Get(':uuid/stream')` endpoint specifically for `.mkv` files:
    *   Set content-type to `video/mp4` and headers for live streaming.
    *   Spawn the `ffmpeg` process with real-time streaming flags (`-preset ultrafast`, `-tune zerolatency`).
    *   Pipe the transcode output directly to `res`.
    *   Listen to `res.on('close')` and call `ffmpegProcess.kill('SIGKILL')` to clean up resources.

---

### Frontend Changes

#### [MODIFY] [page.tsx](file:///g:/dropmidia/frontend/app/drive/page.tsx)
*   Add `mkv` to the list of previewable formats in `isPreviewable(name)` and `isVideoFile(name)`.
*   Since `.mkv` files transcode directly to `.mp4` on the backend, standard browser playback controls, source binding, and fullscreen toggles will work natively out-of-the-box!

---

## Verification Plan

### Automated / Manual Verification
1.  **Install Dependencies**: Run `npm install` in `/backend` to install `fluent-ffmpeg` and `@ffmpeg-installer/ffmpeg`.
2.  **Verify Server Start**: Start the NestJS backend and verify it launches cleanly without typescript compilation errors.
3.  **Upload `.mkv` Video**: Upload a sample `.mkv` video file using the DropMidia web app.
4.  **Observe Playback**: Click on the `.mkv` file. The sidebar preview should show the video and start playing H.264 video instantly in the browser.
5.  **Verify Process Cleanup**: Start a task manager or terminal, play the video, then close it. Ensure the backend `ffmpeg.exe` process is terminated immediately.
6.  **Verify Build Integrity**: Compile the production bundle for both backend and frontend to ensure no build errors.
