const shapes:Record<string,string>={
  launch:'M3 12 21 2l-6 20-4-8-8-2Zm8 2L21 2',
  ship:'M12 2 2 19l7-2 3 5 3-5 7 2L12 2Zm0 6v5M4 11l1-5m15 5-1-5',
  record:'M8 16h8V4H8zM2 16h4V9H2zm16 0h4V6h-4zM2 20h20',
  sound:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14',
  mute:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
  fullscreen:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  exitfull:'M3 9h6V3m6 0v6h6m0 6h-6v6m-6 0v-6H3',
  settings:'M9 4l1-2h4l1 2 2 1 2-.3 2.3 3.7-1.6 2.2v2.8l1.6 2.2-2.3 3.7-2-.3-2 1-1 2h-4l-1-2-2-1-2 .3-2.3-3.7 1.6-2.2v-2.8L2.7 8.4 5 4.7 7 5z M15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 0 0 7 0',
  back:'M20 12H4m7-7-7 7 7 7',
  next:'M9 5l7 7-7 7',
  prev:'M15 5l-7 7 7 7',
  pause:'M7 4v16m10 0V4',
  trophy:'M6 3h12c0 9-3 12-6 12S6 12 6 3Zm0 2H2q0 7 6 7m10-7h4q0 7-6 7m-4 3v5m-5 1h10',
  bolt:'M14 2 4 14h7l-1 8 10-13h-7l1-7Z',
  shield:'M3 5l9-3 9 3v6q0 7-9 11-9-4-9-11ZM8 11l3 3 5-5',
  danger:'M12 3 1 21h22L12 3Zm0 6v5m0 3v.5',
  lock:'M5 10h14v11H5zm3 0V7a4 4 0 0 1 8 0v3m-4 4v3',
  check:'M3 12l6 6L21 6',
  aim:'M3 12h5m8 0h5m-9-9v5m0 8v5m8-9a8 8 0 0 1-16 0 8 8 0 1 1 16 0Z',
  return:'M20 5v10H4l5-5m-5 5 5 5',
  drone:'M3 5l5 2 4-3 4 3 5-2-2 10-4-2-3 6-3-6-4 2Zm7 5h4',
  burst:'M4 19V9l3-5 3 5v10H4zm10 0V9l3-5 3 5v10h-6ZM4 15h6m4 0h6',
  keyboard:'M2 5h20v14H2zM5 9h1m3 0h1m3 0h1m3 0h1M5 12h1m3 0h1m3 0h1m3 0h1M8 15h8',
}
export function icon(name:string,cl='') {
  return `<svg aria-hidden="true" class="icon ${cl}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[name]}"/></svg>`
}
export const crest=`<svg viewBox="0 0 62 44" width="62" height="44" aria-hidden="true" fill="currentColor">
<path d="M31 1 11 35l20-12 20 12zM31 29 20 36l11 7 11-7z" fill-rule="evenodd"/>
<path d="M23 5 4 14l10 2 9-11ZM0 18 11 29l3-7zM39 5l19 9-10 2-9-11Zm23 13L51 29l-3-7z" fill="#58dffd"/></svg>`

// Original outlined title lettering, drawn in four 100-unit cells.
export const logo=`<svg class="logotype" role="img" aria-label="星环防线" viewBox="0 0 428 107">
<defs><linearGradient id="metal" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".52" stop-color="#f5fcff"/><stop offset=".9" stop-color="#c4daeb"/><stop offset="1" stop-color="#94c5de"/></linearGradient></defs>
<g fill="url(#metal)" transform="translate(21 3) skewX(-11)" fill-rule="evenodd">
<path d="M9 0h83v39H9zM25 10v5h51v-5zM25 24v5h51v-5zM11 43h16l-2 5h15v-6h18v6h36v12H58v6h33v11H58v7h40v13H0V84h40v-7H7l6-11h27v-6H20l-2 3H0z"/>
<path transform="translate(102)" d="M3 3h37v14H30v18h9v14h-9v19l10-3v15L1 94V77l13-4V49H4V35h10V17H3zM44 3h54v14H84l-5 12h2v68H64V57L43 78V55l22-38H44zM84 33h5l11 22v24L84 58z"/>
<path transform="translate(205)" d="M1 1h36v15l-8 22 8 19v20l-8 7H17V71h5V60l-7-21 7-24h-7v82H1zM42 11h18L56 0h18l5 11h18v14H64l-1 10h31l-3 51-10 11H58V82h16l2-33H62l-3 25-10 23H30l13-27 5-45h-9z"/>
<path transform="translate(306)" d="M18 0h17L15 31h9l8-13h15L19 60l16-3v14L0 77V64l14-21H0V30zM0 83l35-8v14L0 98zM48 13l9-1-1-12h17l1 10 22-3v13l-21 3 1 10 21-3v14l-20 3 2 11 7-9h15L84 73l6 10 10-6v15l-8 6H81l-9-13-10 12H41l23-24-4-24-21 3V38l20-3-1-10-15 2v-9z"/>
</g></svg>`
