# Implementation Plan: mpegts.js Transmuxing for `.ts` Media Preview

This plan details the integration of the `mpegts.js` library into the DropMidia Next.js frontend, enabling native real-time playback of MPEG2-TS (`.ts` and `.mts`) files inside standard browser environments using Media Source Extensions (MSE).

## User Review Required

> [!NOTE]
> Standard HTML5 `<video>` tags do not support playing `.ts` files directly in Chrome, Firefox, or Edge. By installing and integrating `mpegts.js`, we will transmux `.ts` streams on-the-fly inside the browser.
>
> **Important details on functionality:**
> 1. We will dynamically load `mpegts.js` only on the client-side to prevent Next.js SSR (Server-Side Rendering) build errors.
> 2. `mpegts.js` works best with servers supporting HTTP Range requests. Fortunately, our NestJS backend already fully supports `Range` streaming!
> 3. Standard controls (play, pause, volume) will work as normal. However, seeking (skipping to different parts of the video) in static `.ts` files can have limited support in browser MSE container decoders, but basic streaming and playback will work flawlessly.

---

## Proposed Changes

### Frontend Component

#### [MODIFY] [page.tsx](file:///g:/dropmidia/frontend/app/drive/page.tsx)
We will modify the preview component to check if the file being played is `.ts` or `.mts`.
- If it is `.ts`/`.mts` (detected via `isVideoFile` which already includes those extensions), we will initialize an `mpegts.js` player instance, attach it to our video `<canvas>` / `<video>` element, and load/play it.
- If it is any other video format (e.g. `.mp4`, `.webm`), we will let the browser play it natively through the standard `<video src={...} />` source.
- We will store a reference to the active `mpegts` player in a React `useRef` to ensure it is destroyed properly when the file changes, is closed, or when the component unmounts, preventing memory leaks and stalled HTTP connections.

##### Lifecycle and SSR Dynamic Import Implementation snippet:
```typescript
// Define a ref to hold the mpegts player instance
const mpegtsPlayerRef = useRef<any>(null);

// Inside the useEffect that responds to previewFile changes:
useEffect(() => {
  // Clean up any existing mpegts player first
  if (mpegtsPlayerRef.current) {
    try {
      mpegtsPlayerRef.current.destroy();
    } catch (e) {
      console.error("Failed to destroy mpegts player:", e);
    }
    mpegtsPlayerRef.current = null;
  }

  if (!previewFile || !videoPreviewRef.current) return;

  const streamUrl = getStreamUrl(previewFile.id);
  const ext = previewFile.name.split('.').pop()?.toLowerCase();

  if (ext === 'ts' || ext === 'mts') {
    // Dynamically import mpegts.js to prevent Next.js SSR issues
    import('mpegts.js').then((mpegtsModule) => {
      const mpegts = mpegtsModule.default;
      if (mpegts.getFeatureList().msePlayback) {
        const player = mpegts.createPlayer({
          type: 'mpegts', // or 'm2ts'
          isLive: false,
          url: streamUrl
        });
        player.attachMediaElement(videoPreviewRef.current!);
        player.load();
        player.play().then(() => setPreviewPlaying(true)).catch(() => {});
        mpegtsPlayerRef.current = player;

        player.on(mpegts.Events.ERROR, () => {
          setPreviewError(true);
          setPreviewPlaying(false);
        });
      } else {
        setPreviewError(true);
      }
    }).catch((err) => {
      console.error("Failed to load mpegts.js", err);
      setPreviewError(true);
    });
  }
}, [previewFile]);
```

---

## Verification Plan

### Automated / Manual Verification
1. **Install Package**: Run `npm install mpegts.js` in the `/frontend` directory and ensure it builds correctly.
2. **Launch Application**: Start the development server (`npm run dev`).
3. **Upload `.ts` Video**: Upload a sample `.ts` video file to the drive.
4. **Open Preview**: Click on the `.ts` file to open the sidebar preview.
5. **Observe Playback**: Verify that the video plays successfully inside the browser without showing the "Format not supported" warning.
6. **Verify Clean Cleanup**: Select other files or close the preview to ensure the stream stops, checking browser network activity in Chrome DevTools to confirm connections are properly closed.
