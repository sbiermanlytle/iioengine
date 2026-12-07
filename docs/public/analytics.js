// Google Analytics 4 for docs.iioengine.com: the "iio Engine docs" web stream in the iioengine.com
// property. It runs only on docs.iioengine.com, so `npm run docs:dev`, previews and CI builds send
// nothing. It is a file rather than an inline script, so the docs' Content-Security-Policy needs no
// hash for it; that policy must allow https://www.googletagmanager.com in script-src and Google
// Analytics' hosts in connect-src and img-src. GA4 counts the first page view itself and, with
// enhanced measurement on, the page views VitePress's router makes (history changes).
;(function () {
  // TO FILL IN: the web stream's measurement ID ("G-…"), from GA4 → Admin → Data streams → iio
  // Engine docs. Until it is set, nothing loads.
  var MEASUREMENT_ID = 'G-XXXXXXXXXX'

  if (window.location.hostname !== 'docs.iioengine.com') return
  if (!/^G-[A-Z0-9]+$/.test(MEASUREMENT_ID) || MEASUREMENT_ID === 'G-XXXXXXXXXX') return

  window.dataLayer = window.dataLayer || []
  // gtag.js reads the arguments objects themselves off dataLayer, so this must push `arguments`.
  window.gtag = function gtag() {
    window.dataLayer.push(arguments)
  }
  window.gtag('js', new Date())
  window.gtag('config', MEASUREMENT_ID)

  var script = document.createElement('script')
  script.async = true
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(MEASUREMENT_ID)
  document.head.appendChild(script)
})()
