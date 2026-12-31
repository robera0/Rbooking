// One Spotify IFrame API script per page, shared by every player/button.
let apiPromise;

/** Pages that may have music call this as they open, so it is ready in time. */
export const getSpotifyApi = () => {
  if (!apiPromise) {
    apiPromise = new Promise((resolve, reject) => {
      const previous = window.onSpotifyIframeApiReady;
      window.onSpotifyIframeApiReady = (api) => {
        if (typeof previous === "function") previous(api);
        resolve(api);
      };
      const script = document.createElement("script");
      script.src = "https://open.spotify.com/embed/iframe-api/v1";
      script.async = true;
      script.onerror = () => {
        apiPromise = undefined; // let a later page try again
        script.remove();
        reject(new Error("Could not load Spotify's player"));
      };
      // That small script then loads the real one from here.
      const link = document.createElement("link");
      link.rel = "preconnect";
      link.href = "https://embed-cdn.spotifycdn.com";
      document.head.appendChild(link);
      document.body.appendChild(script);
    });
  }
  return apiPromise;
};
