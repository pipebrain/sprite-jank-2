import React from 'react';

// Each glyph is drawn on a square grid in its own face's coordinate system.
// Inset strokes stay distinct even at the small size used by the app bar.
export function Logo(){
  return <svg viewBox="0 0 64 70" width="32" height="35" aria-hidden="true" focusable="false">
    <g fillRule="evenodd">
      <path fill="#ffc17e" transform="matrix(1 .52 -1 .52 32 1)"
        d="M0 0H30V30H0Z M5 4H25V17H11V20H25V26H5V12H19V10H5Z"/>
      <path fill="#ff792f" transform="matrix(1 .52 0 1.04 2 20)"
        d="M0 0H28V31H0Z M4 4H24V10H10V13H24V27H4V21H18V18H4Z"/>
      <path fill="#ffa347" transform="matrix(1 -.52 0 1.04 34 34.56)"
        d="M0 0H28V31H0Z M8 4H25V10H21V24H18V27H6V24H3V16H10V21H14V10H8Z"/>
    </g>
  </svg>;
}
