// Render and exercise the real bundle using synthetic local HTTP responses.
// Never contacts a deployment host, GitHub, or an external account.
const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const esbuild = require('esbuild')
const {chromium} = require('playwright')
const root = path.resolve(__dirname, '..')
const out = path.join(root, 'dev/out/navigation-review')
const user = {id: 1, username: 'sean', displayName: 'Sean'}
const errors = []

async function assertKeyboardFits(keyboard, keySelector, count) {
  const keys = keyboard.locator(keySelector)
  assert.equal(await keys.count(), count, 'all pitches are rendered')
  const [scrollWidth, clientWidth] = await keyboard.evaluate(element => [element.scrollWidth, element.clientWidth])
  assert.equal(scrollWidth, clientWidth, 'keyboard fits without horizontal scrolling')
  const bounds = await keyboard.boundingBox()
  for (const key of await keys.all()) {
    const box = await key.boundingBox()
    assert.ok(box.width > 0 && box.x >= bounds.x - 0.1 && box.x + box.width <= bounds.x + bounds.width + 0.1,
      'each key is fully inside the keyboard')
  }
}

async function main() {
  fs.mkdirSync(out, {recursive: true})
  const {buildAssets} = await import('./build_assets.mjs')
  buildAssets()
  await esbuild.build({absWorkingDir: root, entryPoints: ['static/js/st/main.jsx'], bundle: true,
    outfile: path.join(out, 'app.js'), nodePaths: ['static/js'], external: ['/static/fonts/*'],
    define: {ST_FRONTEND_ONLY: 'false'}})
  let driveStarts = 0
  let driveRefreshes = 0
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const json = (value, headers = {}) => {res.writeHead(200, {'Content-Type': 'application/json', ...headers}); res.end(JSON.stringify(value))}
    if (url.pathname === '/songs.json') return json({songs: [], my_songs: []})
    if (url.pathname === '/trainer-preferences.json') { req.resume(); req.on('end', () => json({success: true})); return }
    if (url.pathname === '/auth/google/start.json') {
      req.resume()
      req.on('end', () => json({authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=browser-test'}))
      return
    }
    if (url.pathname === '/auth/drive/token.json') {
      req.resume()
      req.on('end', () => {
        if (!/driveConnected=1/.test(req.headers.cookie || '')) return json({connected: false})
        driveRefreshes++
        return json({connected: true, accessToken: 'browser-test'})
      })
      return
    }
    if (url.pathname === '/auth/drive/start.json') {
      driveStarts++
      req.resume()
      req.on('end', () => json({authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=drive-browser'}))
      return
    }
    if (url.pathname === '/auth/google/callback' && url.searchParams.get('state') === 'drive-browser') {
      res.writeHead(200, {'Content-Type': 'text/html', 'Set-Cookie': 'driveConnected=1; Path=/; SameSite=Lax'})
      res.end('<script>window.opener.postMessage({googleDrive:"connected"}, window.location.origin); window.close()</script>')
      return
    }
    if (url.pathname === '/auth/google/callback') {
      res.writeHead(302, {Location: '/account', 'Set-Cookie': ['signedIn=1; Path=/; SameSite=Lax', 'googleAccount=created; Path=/; SameSite=Lax']})
      res.end()
      return
    }
    if (url.pathname === '/csrf-token.json') return json({csrfToken: 'preview-csrf'})
    if (['/login.json', '/register.json'].includes(url.pathname)) {
      req.resume(); req.on('end', () => json({currentUser: user}, {'Set-Cookie': 'signedIn=1; Path=/; SameSite=Lax'})); return
    }
    if (url.pathname === '/feedback.json') return json({success: true, threshold: 5, issues: [{number: 101,
      title: 'Make scrolling notes easier to follow', votes: 3, voted: false, url: '#issue-101'}]})
    const relative = url.pathname === '/bundle.js' ? 'dev/out/navigation-review/app.js' :
      url.pathname === '/bundle.css' ? 'dev/out/navigation-review/app.css' : url.pathname.startsWith('/static/') ? url.pathname.slice(1) : null
    if (relative) {
      const file = path.resolve(root, relative)
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {res.writeHead(404); res.end(); return}
      const type = {'.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff': 'font/woff', '.woff2': 'font/woff2'}
      res.setHeader('Content-Type', type[path.extname(file)] || 'application/octet-stream')
      fs.createReadStream(file).pipe(res); return
    }
    res.setHeader('Content-Type', 'text/html')
    const session = /signedIn=1/.test(req.headers.cookie || '') ? {currentUser: user} : {}
    if (/driveFixture=1/.test(req.headers.cookie || '')) session.googleDriveEnabled = true
    session.features = {guitarTab: !/guitarTab=off/.test(req.headers.cookie || '')}
    if (/googleLoginFixture=1/.test(req.headers.cookie || '')) session.googleLoginEnabled = true
    if (session.currentUser && /googleAccount=created/.test(req.headers.cookie || '')) {
      session.currentUser = {...session.currentUser, username: 'google-browserfixture', googleLinked: true,
        googleCreated: true, displayName: undefined, defaultDisplayName: 'Test musician'}
    }
    if (session.currentUser && /googleAccount=linked/.test(req.headers.cookie || '')) {
      session.currentUser = {...session.currentUser, googleLinked: true}
    }
    res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta id="csrf_token" content="preview-csrf"><link rel="stylesheet" href="/bundle.css"></head><body><div id="page"></div><script>window.ST_initial_session=${JSON.stringify(session)};Object.defineProperty(navigator,'requestMIDIAccess',{value:window.testMidiAccess});</script><script src="/bundle.js"></script></body></html>`)
  })
  let browser
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const base = `http://127.0.0.1:${server.address().port}`
    browser = await chromium.launch({headless: true, ...(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {})})
    for (const hasTouch of [false, true]) {
      const context = await browser.newContext({hasTouch, viewport: hasTouch
        ? {width: 390, height: 844} : {width: 1280, height: 1050}})
      const page = await context.newPage()
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(base + '/drum-machine')
      const editor = page.getByRole('region', {name: 'Pattern editor'})
      const grid = editor.getByRole('table')
      await grid.waitFor()
      const steps = grid.locator('tbody td button')
      const square = async count => {
        assert.equal(await steps.count(), count * 8)
        assert.ok(await steps.evaluateAll((buttons, minSize) => buttons.every(button => {
          const {width, height} = button.getBoundingClientRect()
          return Math.abs(width - height) < 0.1 && width >= minSize
        }), hasTouch ? 44 : 40), 'all drum steps are square and large enough for the input')
      }
      await square(16)
      await page.screenshot({path: path.join(out, `drum-grid-${hasTouch ? 'mobile' : 'desktop'}.png`)})
      await page.getByLabel('Length').selectOption('2')
      await page.getByLabel('Time signature').selectOption('6/8')
      await square(48)
      await page.getByRole('combobox', {name: /Subdivision/}).selectOption('triplet')
      await square(36)
      await grid.getByRole('columnheader', {name: '2.6', exact: true}).waitFor()
      await grid.getByRole('columnheader', {name: 'trip', exact: true}).first().waitFor()
      const scroll = page.locator('[aria-label="Scrollable drum steps"]')
      assert.ok(await scroll.evaluate(el => el.scrollWidth > el.clientWidth))
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await scroll.evaluate(el => { el.scrollLeft = el.scrollWidth })
      const track = grid.getByRole('button', {name: 'Mute Kick', exact: true})
      const trackBox = await track.boundingBox()
      const scrollBox = await scroll.boundingBox()
      assert.ok(trackBox.x >= scrollBox.x && trackBox.x + trackBox.width <= scrollBox.x + scrollBox.width)
      const step = grid.getByRole('button', {name: 'Kick, bar 2, beat 6, subdivision 3', exact: true})
      const pressed = await step.getAttribute('aria-pressed')
      if (hasTouch) await step.tap()
      else await step.press('Space')
      assert.notEqual(await step.getAttribute('aria-pressed'), pressed)
      await page.screenshot({path: path.join(out, `drum-grid-triplets-${hasTouch ? 'mobile' : 'desktop'}.png`)})
      const playback = page.getByRole('region', {name: 'Playback controls'})
      await playback.getByRole('button', {name: 'Play', exact: true}).click()
      const playhead = grid.locator('thead [class*="playhead"]')
      await playhead.waitFor()
      await playback.getByRole('button', {name: 'Stop', exact: true}).click()
      await playhead.waitFor({state: 'detached'})
      await context.close()
    }

    for (const [device, viewport] of [
      ['desktop', {width: 1280, height: 900}],
      ['mobile', {width: 390, height: 844}],
    ]) {
      const context = await browser.newContext({viewport})
      const page = await context.newPage()
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(base + '/')
      const session = page.getByRole('region', {name: 'Practice session'})
      const staffBox = session.locator('[class*="sight_reading_page_staff_wrapper"]')
      const keyboard = session.locator('.keyboard')
      for (const [staff, pitches] of [
        ['treble', [67, 57, 84]],
        ['bass', [48, 36, 64]],
        ['grand', [60, 36, 84]],
      ]) {
        let baseline
        for (const pitch of pitches) {
          await page.evaluate(({staff, pitch}) => {
            localStorage.setItem('sightreading.trainer.v1', JSON.stringify({
              version: 1, staff, generator: 'random', key: 'C', generatorSettings: {notes: 1, noteRange: [pitch, pitch]},
            }))
          }, {staff, pitch})
          await page.goto(base + '/staff')
          await staffBox.locator(`[data-midi-note="${pitch}"]`).first().waitFor()
          const bounds = await staffBox.boundingBox()
          const geometry = [bounds.height, (await keyboard.boundingBox()).y - bounds.y]
          baseline ||= geometry
          assert.deepEqual(geometry, baseline, `${staff} ${device} keeps the score and keyboard stable at MIDI pitch ${pitch}`)
          assert.ok(await staffBox.evaluate(element => {
            const {top, bottom} = element.getBoundingClientRect()
            const glyphs = element.querySelectorAll('[data-midi-note] img, [class*="ledger_line"]')
            return glyphs.length > 0 && [...glyphs].every(glyph => {
              const bounds = glyph.getBoundingClientRect()
              return bounds.top >= top && bounds.bottom <= bottom
            })
          }), `${staff} ${device} keeps the full noteheads and ledger lines visible at MIDI pitch ${pitch}`)
          if (staff === 'grand' && pitch !== pitches[0]) {
            await page.screenshot({path: path.join(out, `fixed-staff-ledgers-${device}-${pitch}.png`)})
          }
          await session.getByRole('button', {name: 'Scroll', exact: true}).click()
          assert.equal((await staffBox.boundingBox()).height, baseline[0])
        }
      }
      await context.close()
    }

    for (const [name, viewport, theme, signedIn] of [
      ['desktop-dark', {width: 1280, height: 900}, 'dark', true],
      ['desktop-light', {width: 1280, height: 900}, 'light', false],
      ['mobile-dark', {width: 390, height: 844}, 'dark', true],
      ['mobile-light', {width: 390, height: 844}, 'light', true],
    ]) {
      const context = await browser.newContext({viewport, colorScheme: theme, hasTouch: viewport.width < 761})
      await context.addInitScript(() => localStorage.setItem('napland:theme', 'system'))
      if (signedIn) await context.addCookies([{name: 'signedIn', value: '1', url: base}])
      const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message))
      await page.goto(base + '/feedback')
      await page.getByRole('heading', {name: 'Help shape the site'}).waitFor()
      await page.getByRole('link', {name: '#101 Make scrolling notes easier to follow'}).waitFor()
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme)
      const header = page.getByRole('banner')
      if (viewport.width < 761) {
        await header.getByRole('button', {name: 'Open navigation', exact: true}).click()
      }
      const home = header.getByRole('link', {name: 'Napland Music Tools'})
      const coffee = header.getByRole('link', {name: 'Buy me a coffee'})
      assert.equal(await coffee.getAttribute('href'), 'https://buymeacoffee.com/naphier')
      assert.equal(await coffee.getAttribute('target'), '_blank')
      assert.equal(await coffee.getAttribute('title'), 'Buy me a coffee')
      assert.equal((await coffee.textContent()).trim(), '')
      const coffeeBox = await coffee.boundingBox()
      const homeBox = await home.boundingBox()
      assert.ok(coffeeBox.width >= 44 && coffeeBox.height >= 44, 'coffee link target size')
      assert.ok(coffeeBox.x >= homeBox.x + homeBox.width, 'coffee link sits right of the wordmark')
      await home.focus()
      await page.keyboard.press('Tab')
      assert.ok(await coffee.evaluate(link => document.activeElement === link))
      assert.ok(await coffee.evaluate(link => getComputedStyle(link).outlineStyle !== 'none'))
      const secondary = header.getByRole('region', {name: 'Site links and appearance'})
      assert.deepEqual(await secondary.getByRole('link').allTextContents(), ['Stats', 'Guide', 'Feedback'])
      for (const label of ['Stats', 'Guide', 'Feedback']) {
        const link = secondary.getByRole('link', {name: label, exact: true})
        assert.equal(await link.getAttribute('title'), label)
        const box = await link.boundingBox(), parent = await secondary.boundingBox()
        assert.ok(box.width >= 44 && box.height >= 36, label + ' target size')
        assert.ok(box.x >= parent.x - 1 && box.x + box.width <= parent.x + parent.width + 1, label + ' stays within its section')
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow')
      await secondary.getByRole('link', {name: 'Guide', exact: true}).focus()
      await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Feedback')
      assert.ok(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none'))
      await page.screenshot({path: path.join(out, name + '.png'), fullPage: false})
      await header.getByRole('button', {name: 'Close navigation', exact: true}).first().click()
      await header.getByRole('button', {name: 'Open navigation', exact: true}).waitFor()
      const toolRail = header.getByRole('complementary', {name: 'Tools and settings'})
      assert.equal((await toolRail.boundingBox()).width, 52)
      await page.reload()
      await header.getByRole('button', {name: 'Open navigation', exact: true}).waitFor()
      assert.equal((await toolRail.boundingBox()).width, 52)
      await header.getByRole('button', {name: 'Open navigation', exact: true}).click()
      await page.reload()
      const closeNavigation = header.getByRole('button', {name: 'Close navigation', exact: true}).first()
      await closeNavigation.waitFor()
      assert.ok((await toolRail.boundingBox()).width > 52)
      await closeNavigation.click()
      const scalesLink = toolRail.getByRole('link', {name: 'Scales', exact: true})
      assert.equal(await scalesLink.textContent(), '')
      assert.equal(await scalesLink.getAttribute('title'), 'Scales')
      await secondary.locator('summary').click()
      const themeChoices = secondary.getByRole('group', {name: 'Color theme'})
      assert.equal(await themeChoices.getByRole('button').count(), 3)
      await themeChoices.getByRole('button', {name: theme === 'dark' ? 'Light' : 'Dark', exact: true}).click()
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme === 'dark' ? 'light' : 'dark')
      await secondary.locator('summary').click()
      await themeChoices.getByRole('button', {name: 'System', exact: true}).click()
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme)
      await scalesLink.click()
      await page.waitForURL(base + '/scales')
      const scaleHeading = page.getByRole('heading', {name: 'Scales', exact: true})
      assert.equal((await scaleHeading.boundingBox()).height, 1, 'page title takes no space')
      const scalePicker = page.getByRole('combobox', {name: 'Scale', exact: true})
      for (const control of [scalePicker, page.locator('main select').first()]) {
        assert.equal(await control.evaluate(element => getComputedStyle(element).borderTopWidth), '0px')
        assert.notEqual(await control.evaluate(element => getComputedStyle(element).backgroundImage), 'none')
      }
      await scalePicker.fill('PENT minor')
      const filtered = page.getByRole('option', {name: 'Minor pentatonic', exact: true})
      await filtered.waitFor()
      assert.equal(await page.getByRole('listbox').getByRole('option').count(), 1)
      await page.screenshot({path: path.join(out, name + '-scale-search.png'), fullPage: false})
      await scalePicker.press('Enter')
      assert.equal(await scalePicker.inputValue(), 'Minor pentatonic')
      assert.equal(await filtered.count(), 0)
      assert.ok(await page.locator('[role="img"][aria-label*="highlighted"]').evaluateAll(notes =>
        notes.some(note => getComputedStyle(note.firstElementChild).backgroundColor === 'rgb(180, 210, 255)')))
      await scalePicker.click()
      await scalePicker.fill('nonsense')
      await page.getByText('No matching scales', {exact: true}).waitFor()
      await scalePicker.press('Escape')
      assert.equal(await scalePicker.inputValue(), 'Minor pentatonic')
      await scalePicker.click()
      await scalePicker.fill('dorian')
      await page.getByRole('option', {name: 'Dorian', exact: true}).click()
      assert.equal(await scalePicker.inputValue(), 'Dorian')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'scale picker fits the viewport')
      await page.reload()
      assert.equal(await scalePicker.inputValue(), 'Dorian')
      await page.locator('main select').first().selectOption('piano')
      const piano = page.getByRole('group', {name: /Two-octave piano/})
      await assertKeyboardFits(piano, '[role="img"]', 25)
      assert.equal((await piano.getByRole('img').nth(0).boundingBox()).height, 312.5)
      assert.equal((await piano.getByRole('img').nth(1).boundingBox()).height, 195.3125)
      // Observe the real Web Audio output without changing its path to the speakers.
      await page.evaluate(() => {
        const nativeConnect = AudioNode.prototype.connect
        AudioNode.prototype.connect = function(destination, ...args) {
          if (this instanceof DynamicsCompressorNode && destination === this.context.destination) {
            window.pianoMeter = this.context.createAnalyser()
            nativeConnect.call(this, window.pianoMeter)
          }
          return nativeConnect.call(this, destination, ...args)
        }
      })
      await toolRail.getByRole('link', {name: 'Piano Synthesizer', exact: true}).click()
      await page.waitForURL(base + '/piano-synth')
      const voice = page.getByRole('combobox', {name: 'Voice', exact: true})
      await voice.waitFor()
      assert.equal(await voice.inputValue(), 'Grand Piano')
      await voice.fill('unavailable')
      await page.getByRole('status').filter({hasText: 'No matching voices'}).waitFor()
      await voice.fill('LEAD square')
      const voiceResult = page.getByRole('option', {name: 'Square Lead', exact: true})
      await voiceResult.waitFor()
      assert.equal(await page.getByRole('listbox').getByRole('option').count(), 1)
      await page.screenshot({path: path.join(out, name + '-synth-search.png')})
      if (viewport.width < 761) await voiceResult.tap()
      else await voice.press('Enter')
      assert.equal(await voice.inputValue(), 'Square Lead')
      assert.equal(await page.evaluate(() => typeof window.pianoMeter), 'undefined', 'search does not play any notes')

      const synthKeyboard = page.getByRole('group', {name: 'Piano keyboard, C3 to C5'})
      const c = synthKeyboard.locator('[data-key-label="C3"]')
      await assertKeyboardFits(synthKeyboard, '[data-note]', 25)
      assert.equal(await c.evaluate(key => getComputedStyle(key, '::before').userSelect), 'none')
      assert.equal(await synthKeyboard.evaluate(keyboard => getComputedStyle(keyboard).touchAction), 'none')
      await page.screenshot({path: path.join(out, name + '-synth.png')})
      const audioIsPlaying = async playing => page.waitForFunction(expected => {
        if (!window.pianoMeter) return false
        const signal = new Float32Array(window.pianoMeter.fftSize)
        window.pianoMeter.getFloatTimeDomainData(signal)
        return signal.some(sample => Math.abs(sample) > .005) === expected
      }, playing, {timeout: 4000})

      if (viewport.width < 761) {
        const session = await context.newCDPSession(page)
        const e = synthKeyboard.locator('[data-key-label="E3"]')
        const boxes = await Promise.all([c.boundingBox(), e.boundingBox()])
        const touches = boxes.map((box, id) => ({id, x: box.x + box.width / 2, y: box.y + box.height * .85}))
        await session.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: touches})
        await audioIsPlaying(true)
        assert.match(await c.getAttribute('class'), /keyboard_active/)
        assert.match(await e.getAttribute('class'), /keyboard_active/)
        assert.equal(await page.evaluate(() => getSelection().toString()), '')
        await session.send('Input.dispatchTouchEvent', {type: 'touchCancel', touchPoints: []})
        await audioIsPlaying(false)
        await session.detach()
      } else {
        await synthKeyboard.focus()
        await page.keyboard.down('z')
        await audioIsPlaying(true)
        assert.match(await c.getAttribute('class'), /keyboard_active/)
        await page.keyboard.up('z')
        await audioIsPlaying(false)
        const box = await c.boundingBox()
        await page.mouse.move(box.x + box.width / 2, box.y + box.height * .85)
        await page.mouse.down()
        await audioIsPlaying(true)
        await page.mouse.move(box.x - 4, box.y + box.height + 4)
        await page.mouse.up()
        await audioIsPlaying(false)
      }
      assert.doesNotMatch(await c.getAttribute('class'), /keyboard_active/)
      await scalesLink.click()
      await page.waitForFunction(() => window.pianoMeter.context.state === 'closed')
      await page.goto(base + '/staff')
      if (signedIn) {
        const saved = page.waitForResponse(response => response.url().endsWith('/trainer-preferences.json'))
        await page.getByRole('button', {name: 'Hide keyboard'}).click()
        assert.equal((await saved).ok(), true)
        await page.waitForFunction(() => localStorage.getItem('sightreading.trainer.pending.v1.user.1') === 'false')
        assert.equal(await page.getByText(/Saving settings|Settings saved to account/).count(), 0)
      }
      const scrollSpeed = page.getByRole('slider', {name: 'Scroll speed'})
      await scrollSpeed.waitFor()
      assert.equal(await scrollSpeed.inputValue(), '100')
      await scrollSpeed.press('Home')
      assert.equal(await scrollSpeed.inputValue(), '30')
      const slowSpeedSave = signedIn && page.waitForResponse(response => {
        if (!response.url().endsWith('/trainer-preferences.json')) return false
        const payload = new URLSearchParams(response.request().postData()).get('preferences')
        const saved = JSON.parse(payload)
        return saved?.speed === 30 && saved.mode === 'scroll'
      })
      const scrollMode = page.getByRole('button', {name: 'Scroll', exact: true})
      await scrollMode.click()
      if (slowSpeedSave) assert.equal((await slowSpeedSave).ok(), true)
      assert.ok(await scrollSpeed.isDisabled())
      await page.reload()
      assert.equal(await scrollMode.getAttribute('aria-pressed'), 'true')
      assert.equal(await scrollSpeed.inputValue(), '30')
      await page.screenshot({path: path.join(out, `staff-slow-scroll-${name}.png`)})
      await context.close()
    }
    const welcome = await browser.newContext({viewport: {width: 1280, height: 850}, colorScheme: 'light'})
    await welcome.addInitScript(() => {
      localStorage.setItem('napland:theme', 'system')
      window.testMidiMessages = []
      window.testMidiInput = {name: 'Test MIDI keys'}
      window.testMidiAccess = async () => ({
        inputs: new Map([['keys', window.testMidiInput]]),
        outputs: new Map([['synth', {id: 'synth', name: 'Test MIDI synth', send: data => window.testMidiMessages.push([...data])}]]),
      })
      window.homePianoNotes = 0
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function(...args) {
        window.homePianoNotes += 1
        return start.apply(this, args)
      }
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function(destination, ...args) {
        if (this instanceof GainNode && destination instanceof AudioDestinationNode) window.homePianoGain = this.gain
        return connect.call(this, destination, ...args)
      }
    })
    const welcomePage = await welcome.newPage()
    welcomePage.on('pageerror', error => errors.push(error.message))
    await welcomePage.goto(base + '/')
    const home = welcomePage.getByRole('main')
    await home.getByRole('heading', {name: 'Welcome to Napland Music Tools', exact: true}).waitFor()
    const browse = home.getByRole('navigation', {name: 'Browse tools'})
    const sidebar = welcomePage.getByRole('navigation', {name: 'Music tools', exact: true})
    for (const group of ['Training', 'Practice', 'Reference']) {
      const sidebarLinks = sidebar.getByRole('region', {name: group}).getByRole('link')
      const tileLinks = browse.getByRole('region', {name: group}).getByRole('link')
      const destinations = links => links.evaluateAll(items => items.map(link => link.getAttribute('href')))
      assert.deepEqual(await destinations(tileLinks), await destinations(sidebarLinks))
    }
    const login = home.getByRole('link', {name: 'Log in', exact: true})
    assert.equal(new URL(await login.getAttribute('href'), base).searchParams.get('return_to'), '/')
    await home.getByRole('link', {name: 'Create account', exact: true}).waitFor()
    const guestStats = home.getByRole('button', {name: 'View stats', exact: true})
    assert.equal(await guestStats.locator('svg').count(), 1)
    await guestStats.press('Enter')
    const statsPrompt = welcomePage.getByRole('dialog', {name: 'View stats'})
    await statsPrompt.getByText('You need an account to view your practice stats.').waitFor()
    const createAccount = statsPrompt.getByRole('link', {name: 'Create account', exact: true})
    const signupUrl = new URL(await createAccount.getAttribute('href'), base)
    assert.equal(signupUrl.pathname, '/register')
    assert.equal(signupUrl.searchParams.get('return_to'), '/stats')
    assert.equal(welcomePage.url(), base + '/')
    await welcomePage.screenshot({path: path.join(out, 'home-stats-account-prompt.png')})
    await welcomePage.keyboard.press('Escape')
    await statsPrompt.waitFor({state: 'hidden'})
    await home.getByText('Internal piano', {exact: true}).waitFor()
    await home.getByRole('button', {name: 'Play test note'}).click()
    await welcomePage.waitForFunction(() => window.homePianoNotes > 0)
    const homeVolume = home.getByRole('slider', {name: 'Internal piano volume'})
    assert.equal(await homeVolume.inputValue(), '100')
    const checkGain = gain => welcomePage.waitForFunction(target => Math.abs(window.homePianoGain?.value - target) < 0.01, gain)
    await checkGain(1)
    await homeVolume.press('End')
    await checkGain(1.5)
    await homeVolume.press('Home')
    await checkGain(0)
    await homeVolume.fill('75')
    await checkGain(0.75)
    const setup = welcomePage.getByRole('dialog', {name: 'Device Setup'})
    const deviceVolume = setup.getByRole('slider', {name: 'Internal piano volume'})
    const keyboardLabels = setup.getByRole('combobox', {name: 'Keyboard labels'})
    await welcomePage.getByRole('button', {name: 'MIDI device setup'}).click()
    assert.equal(await keyboardLabels.inputValue(), '4')
    assert.deepEqual(await keyboardLabels.getByRole('option').allTextContents(), [
      'Middle C = C5 (MIDI notation)', 'Middle C = C4 (Standard)', 'Middle C = C3 (Yamaha Standard)',
    ])
    assert.equal(await deviceVolume.inputValue(), '75')
    assert.equal(await setup.getByRole('button', {name: /save/i}).count(), 0)
    await deviceVolume.fill('125')
    await checkGain(1.25)
    await welcomePage.screenshot({path: path.join(out, 'device-setup-desktop-light.png'), animations: 'disabled'})
    await setup.getByRole('button', {name: 'Close device setup'}).click()
    assert.equal(await homeVolume.inputValue(), '125')
    await welcomePage.screenshot({path: path.join(out, 'home-desktop-light.png')})
    assert.equal(await home.getByRole('link', {name: 'Start Staff training'}).count(), 0)
    await browse.getByRole('link', {name: 'Staff', exact: true}).click()
    await welcomePage.waitForURL(base + '/staff')
    await welcomePage.getByRole('heading', {name: 'Sight Reading'}).waitFor()
    const middleC = welcomePage.locator('.keyboard [data-note="C5"]')
    assert.equal(await middleC.getAttribute('data-key-label'), 'C4')
    await welcomePage.goto(base + '/staff2')
    await welcomePage.getByRole('region', {name: 'Practice session'}).waitFor()
    await welcome.addCookies([{name: 'guitarTab', value: 'off', url: base}, {name: 'signedIn', value: '1', url: base}])
    await welcomePage.emulateMedia({colorScheme: 'dark'})
    await welcomePage.goto(base + '/')
    await home.getByRole('heading', {name: 'Welcome back, Sean', exact: true}).waitFor()
    const statsLink = home.getByRole('link', {name: 'View stats', exact: true})
    const accountLink = home.getByRole('link', {name: 'Account', exact: true})
    assert.equal(await statsLink.getAttribute('href'), '/stats')
    assert.equal(await statsLink.locator('svg').count(), 1)
    assert.equal(await accountLink.getAttribute('href'), '/account')
    assert.equal(await accountLink.locator('svg').count(), 1)
    assert.equal(await home.getByRole('button', {name: 'Change output'}).locator('svg').count(), 1)
    assert.equal(await browse.getByRole('link', {name: 'Guitar Tab'}).count(), 0)
    assert.equal(await login.count(), 0)
    await welcomePage.screenshot({path: path.join(out, 'home-returning-desktop-dark.png')})
    await welcomePage.setViewportSize({width: 390, height: 844})
    await welcomePage.reload()
    await accountLink.waitFor()
    await welcomePage.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth)
    await welcomePage.screenshot({path: path.join(out, 'home-mobile-dark.png')})
    await home.getByRole('button', {name: 'Change output'}).click()
    assert.equal(await deviceVolume.inputValue(), '125')
    await welcomePage.screenshot({path: path.join(out, 'device-setup-mobile-dark.png'), animations: 'disabled'})
    const outputType = setup.getByRole('combobox', {name: 'Output type'})
    await outputType.selectOption('none')
    assert.equal(await deviceVolume.count(), 0)
    assert.equal(await keyboardLabels.inputValue(), '4')
    assert.equal(await welcomePage.evaluate(() => localStorage.getItem('defaults:outputDeviceType')), 'none')
    await welcomePage.reload()
    await home.getByText('Off', {exact: true}).waitFor()
    assert.ok(await home.getByRole('button', {name: 'Play test note'}).isDisabled())
    await home.getByRole('button', {name: 'Change output'}).click()
    await setup.getByRole('button', {name: 'Test MIDI keys'}).click()
    await setup.getByRole('checkbox', {name: 'Forward MIDI input to output'}).check()
    await outputType.selectOption('midi')
    await setup.getByRole('button', {name: 'Test MIDI synth'}).click()
    await setup.getByRole('combobox', {name: 'Instrument'}).selectOption('24')
    await setup.getByRole('button', {name: 'Play test note'}).click()
    await welcomePage.waitForFunction(() => window.testMidiMessages.some(([command, pitch, velocity]) => command === 144 && pitch === 60 && velocity > 0))
    await welcomePage.reload()
    await home.getByText('Test MIDI synth', {exact: true}).waitFor()
    await welcomePage.getByRole('button', {name: 'MIDI device: Test MIDI keys'}).click()
    assert.ok(await setup.getByRole('checkbox', {name: 'Forward MIDI input to output'}).isChecked())
    assert.equal(await setup.getByRole('combobox', {name: 'Instrument'}).inputValue(), '24')
    await setup.getByRole('button', {name: 'Test MIDI keys'}).click()
    assert.equal(await welcomePage.evaluate(() => window.testMidiInput.onmidimessage), undefined)
    await keyboardLabels.selectOption('3')
    await welcomePage.goto(base + '/staff')
    assert.equal(await middleC.getAttribute('data-key-label'), 'C3')
    const playMiddleC = async () => {
      await welcomePage.evaluate(() => { window.testMidiMessages.length = 0 })
      await middleC.click()
      assert.deepEqual(await welcomePage.evaluate(() => window.testMidiMessages
        .filter(([status]) => status === 144 || status === 128).map(([status, pitch]) => [status, pitch])), [[144, 60], [128, 60]])
    }
    await playMiddleC()
    const deviceSetup = welcomePage.getByRole('button', {name: 'MIDI device setup', exact: true})
    await deviceSetup.click()
    assert.equal(await keyboardLabels.inputValue(), '3')
    await keyboardLabels.selectOption('5')
    await setup.getByRole('button', {name: 'Close device setup'}).click()
    assert.equal(await middleC.getAttribute('data-key-label'), 'C5')
    await playMiddleC()
    await welcomePage.goto(base + '/scales')
    await welcomePage.locator('main select').first().selectOption('piano')
    const scaleMiddleC = welcomePage.getByRole('group', {name: /Two-octave piano/}).locator('[data-pitch="60"]')
    assert.match(await scaleMiddleC.getAttribute('aria-label'), /^C5\b/)
    await welcomePage.goto(base + '/')
    await home.getByRole('button', {name: 'Change output'}).click()
    await outputType.selectOption('internal')
    await keyboardLabels.selectOption('4')
    assert.equal(await deviceVolume.inputValue(), '125')
    await welcomePage.keyboard.press('Escape')
    await setup.waitFor({state: 'hidden'})
    assert.equal(await homeVolume.inputValue(), '125')
    await welcome.close()

    for (const [name, viewport] of [
      ['desktop', {width: 1280, height: 900}], ['mobile', {width: 390, height: 844}],
    ]) {
      const context = await browser.newContext({viewport, hasTouch: name === 'mobile'})
      await context.addInitScript(() => {
        localStorage.setItem('defaults:outputDeviceType', 'midi')
        localStorage.setItem('defaults:midiOutput', JSON.stringify({id: 'test', channel: 0, program: 0}))
        window.testMidiNotes = []
        window.testMidiAccess = async () => ({
          inputs: new Map(), outputs: new Map([['test', {id: 'test', name: 'Test output', send: ([status, note]) => {
            if (status === 144) window.testMidiNotes.push(note)
          }}]]),
        })
      })
      let failOnce = name === 'desktop'
      await context.route('**/static/music/interval_melodies/*.lml?*', route => {
        if (failOnce) {
          failOnce = false
          return route.fulfill({status: 404})
        }
        return route.fulfill({body: 'c5 d5'})
      })
      const page = await context.newPage()
      page.on('pageerror', error => errors.push(error.message))
      await page.goto(base + '/ear-training')
      if (name === 'desktop') {
        await page.getByRole('alert').getByText('Could not load the interval exercises.').waitFor()
        await page.getByRole('button', {name: 'Retry', exact: true}).click()
      }
      const newInterval = page.getByRole('button', {name: 'New interval', exact: true})
      await newInterval.waitFor()
      const intervalChoices = page.getByRole('group', {name: 'Interval answers'})
      assert.ok(await intervalChoices.getByRole('button', {name: 'Major second ascending', exact: true}).isDisabled())
      await page.getByText('Practice options', {exact: true}).click()
      await page.getByRole('button', {name: 'All off', exact: true}).click()
      assert.ok(await newInterval.isDisabled())
      await page.getByRole('checkbox', {name: 'Minor second ascending', exact: true}).check()
      await page.getByRole('checkbox', {name: 'Major second ascending', exact: true}).check()
      await page.getByText('Practice options', {exact: true}).click()
      await newInterval.click()
      await page.getByRole('status').getByText('Choose your answer.', {exact: true}).waitFor()
      const intervalNotes = await page.evaluate(() => window.testMidiNotes)
      assert.equal(intervalNotes.length, 2)
      assert.equal(intervalNotes[0], 60)
      assert.ok([61, 62].includes(intervalNotes[1]))
      const correct = intervalNotes[1] === 62 ? 'Major second ascending' : 'Minor second ascending'
      const answer = name === 'desktop' ? (intervalNotes[1] === 62 ? 'Minor second ascending' : 'Major second ascending') : correct
      await intervalChoices.getByRole('button', {name: answer, exact: true}).click()
      await page.getByRole('status').getByText(name === 'desktop' ? `The answer was ${correct}.` : 'Correct!', {exact: true}).waitFor()
      await page.screenshot({path: path.join(out, `ear-interval-answer-${name}.png`)})
      if (name === 'mobile') await page.getByRole('button', {name: 'Exercises', exact: true}).click()
      await page.getByRole('link', {name: 'Play Back Melodies', exact: true}).click()
      const piano = page.getByRole('group', {name: /Melody answer keyboard/})
      await piano.waitFor()
      await assertKeyboardFits(piano, 'button[data-note]', 25)
      const newMelody = page.getByRole('button', {name: 'New melody', exact: true})
      assert.ok((await newMelody.boundingBox()).y < (await piano.boundingBox()).y)
      await page.evaluate(() => { window.testMidiNotes.length = 0 })
      await newMelody.click()
      await page.getByRole('status').getByText('Play the notes you heard.', {exact: true}).waitFor()
      const notes = await page.evaluate(() => window.testMidiNotes.splice(0))
      assert.equal(notes.length, 3)
      await page.getByRole('button', {name: 'Repeat melody', exact: true}).click()
      await page.getByRole('status').getByText('Play the notes you heard.', {exact: true}).waitFor()
      assert.deepEqual(await page.evaluate(() => window.testMidiNotes.splice(0)), notes)
      for (const pitch of notes) {
        const note = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][pitch % 12] + Math.floor(pitch / 12)
        const key = piano.locator(`button[data-note="${note}"]`)
        if (name === 'mobile') await key.tap({position: {x: 3, y: (await key.boundingBox()).height - 5}})
        else await key.press('Enter')
      }
      await page.getByRole('status').getByText('You got it', {exact: true}).waitFor()
      assert.deepEqual(await page.evaluate(() => window.testMidiNotes), notes, 'each answer key sounds once')
      await page.screenshot({path: path.join(out, `ear-melody-keyboard-${name}.png`)})

      await context.route('**/songs/987.json', route => route.fulfill({json: {
        song: {id: 987, title: 'Practice fixture', song: 'c5 d5 e5'},
      }}))
      await page.goto(base + '/song/987/practice-fixture')
      const playAlongPiano = page.getByRole('group', {name: /Play Along piano/})
      await playAlongPiano.waitFor()
      await assertKeyboardFits(playAlongPiano, '[data-note]', 36)
      await page.getByText('Press Play to hear the song.', {exact: false}).waitFor()
      await page.getByRole('button', {name: 'Play', exact: true}).click()
      await page.getByRole('button', {name: 'Pause', exact: true}).waitFor()
      await page.getByRole('button', {name: 'Pause', exact: true}).click()
      await page.screenshot({path: path.join(out, `play-along-controls-${name}.png`)})
      await page.goto(base + '/play-along/beginner/missing')
      await page.getByRole('alert').getByText('Beginner song not found', {exact: false}).waitFor()
      assert.equal(await playAlongPiano.count(), 0)
      await page.getByRole('link', {name: 'Back to songs', exact: true}).click()
      await page.getByRole('heading', {name: 'Beginner songs', exact: true}).waitFor()
      await context.close()
    }

    const studio = await browser.newContext({viewport: {width: 1280, height: 850}, colorScheme: 'light'})
    const studioPage = await studio.newPage()
    studioPage.on('pageerror', error => errors.push(error.message))
    await studioPage.goto(base + '/staff')
    await studioPage.getByRole('heading', {name: 'Sight Reading'}).waitFor()
    const session = studioPage.getByRole('region', {name: 'Practice session'})
    assert.equal(await studioPage.locator('html').getAttribute('data-theme'), 'dark')
    assert.equal(await session.evaluate(panel => getComputedStyle(panel).borderTopLeftRadius), '5px')
    await studioPage.getByRole('button', {name: 'Hide keyboard'}).click()
    assert.equal(await session.locator('.keyboard').count(), 0)
    await studioPage.getByRole('button', {name: 'Show keyboard'}).click()
    await session.locator('.keyboard').waitFor()
    assert.equal((await session.locator('.keyboard').boundingBox()).height, 150)
    await studioPage.screenshot({path: path.join(out, 'royal-blue-treble.png')})
    await studioPage.getByRole('button', {name: 'Configure trainer'}).click()
    await studioPage.getByRole('button', {name: 'grand', exact: true}).click()
    await studioPage.getByRole('button', {name: 'Close', exact: true}).click()
    await studioPage.getByRole('heading', {name: 'Settings', exact: true}).waitFor({state: 'detached'})
    await session.locator('[class*="grand_staff"]').waitFor()
    assert.equal(await session.locator('[class*="cleff"]').count(), 2)
    await studioPage.getByRole('banner').getByRole('button', {name: 'Close navigation', exact: true}).first().click()
    await assertKeyboardFits(session.locator('.keyboard'), '[data-note]', 49)
    await studioPage.screenshot({path: path.join(out, 'royal-blue-grand.png')})
    await studioPage.setViewportSize({width: 390, height: 844})
    await assertKeyboardFits(session.locator('.keyboard'), '[data-note]', 49)
    await session.locator('.keyboard').scrollIntoViewIfNeeded()
    await studioPage.screenshot({path: path.join(out, 'grand-mobile-keyboard.png')})
    await studioPage.setViewportSize({width: 1280, height: 850})
    await studioPage.goto(base + '/chord-lab?frets=x,3,2,0,1,0&chord=C')
    const fretboard = studioPage.getByRole('region', {name: 'Fretboard', exact: true})
    const matches = studioPage.getByRole('region', {name: 'Chord Matches'})
    await matches.getByRole('tab', {name: /^C /}).first().waitFor()
    assert.equal(await fretboard.evaluate(panel => getComputedStyle(panel).borderTopLeftRadius), '5px')
    assert.equal(await matches.evaluate(panel => getComputedStyle(panel).borderTopLeftRadius), '5px')
    const board = await fretboard.boundingBox(), result = await matches.boundingBox()
    assert.ok(result.y - (board.y + board.height) <= 8.5, 'the fretboard and analysis share the compact panel gap')
    await studioPage.screenshot({path: path.join(out, 'royal-blue-chord-lab.png')})
    await studioPage.getByRole('button', {name: 'Options'}).click()
    await studioPage.getByRole('dialog', {name: 'Options'}).waitFor()
    await studioPage.keyboard.press('Escape')
    await studioPage.goto(base + '/chord-lab?frets=x,4,3,3,2,1')
    const minorInversion = matches.getByRole('tab', {name: /^B♭m\/D♭/})
    await minorInversion.waitFor()
    assert.equal(await minorInversion.getAttribute('aria-selected'), 'true')
    assert.match(await minorInversion.textContent(), /B♭ · D♭ · F/)
    await matches.getByText('1 · ♭3 · 5', {exact: true}).waitFor()
    assert.equal(await matches.getByRole('tab', {name: /Q♭4/}).count(), 0)
    await studioPage.screenshot({path: path.join(out, 'chord-lab-standard-inversion.png')})

    await studioPage.goto(base + '/chord-reference')
    const chordSearch = studioPage.getByLabel('Search chords', {exact: true})
    await chordSearch.fill('quartal')
    await studioPage.getByRole('status').filter({hasText: 'No chords matched'}).waitFor()
    for (const [symbol, frets] of [['A7', '5,x,5,6,5,x'], ['Dm7', 'x,5,x,5,6,5']]) {
      await chordSearch.fill(symbol)
      const shape = studioPage.locator(`a[href="/chord-lab?frets=${frets}&chord=${symbol}"]`)
      await shape.waitFor()
      assert.equal(await shape.getAttribute('aria-label'), `Open ${symbol} in Chord Lab`)
      if (symbol === 'A7') {
        await studioPage.getByText('Drop 2', {exact: true}).first().waitFor()
        await studioPage.getByText('Drop 3', {exact: true}).first().waitFor()
      }
      await shape.scrollIntoViewIfNeeded()
      await studioPage.screenshot({path: path.join(out, `chord-reference-${symbol}.png`)})
    }
    for (const symbol of ['Cmaj7/E', 'Dm7/F', 'Bm7b5/D', 'Cdim7/A']) {
      await chordSearch.fill(symbol)
      await studioPage.getByRole('heading', {name: symbol.replace('b5', '♭5'), exact: true}).waitFor()
      assert.equal(await studioPage.getByText('Drop 2', {exact: true}).count(), 3)
      assert.equal(await studioPage.getByText('Drop 3', {exact: true}).count(), 2)
    }
    await studioPage.screenshot({path: path.join(out, 'chord-reference-drop-inversions.png')})
    await studioPage.getByRole('link', {name: 'Open Cdim7/A in Chord Lab', exact: true}).first().click()
    const diminishedInversion = matches.getByRole('tab', {name: /^Cdim7\/A/})
    await diminishedInversion.waitFor()
    assert.equal(await diminishedInversion.getAttribute('aria-selected'), 'true')
    await studioPage.goto(base + '/chord-sheet')
    await studioPage.getByRole('heading', {name: 'Chord Sheet Maker'}).waitFor()
    await studioPage.screenshot({path: path.join(out, 'royal-blue-chord-sheet.png')})
    await studioPage.getByRole('button', {name: 'Import', exact: true}).click()
    const importDialog = studioPage.getByRole('dialog', {name: 'Import', exact: true})
    await importDialog.waitFor()
    assert.equal(await importDialog.evaluate(dialog => getComputedStyle(dialog).borderTopLeftRadius), '5px')
    await studioPage.keyboard.press('Escape')
    await importDialog.waitFor({state: 'hidden'})
    await studioPage.goto(base + '/play-along')
    await studioPage.getByRole('heading', {name: 'Play Along', exact: true}).waitFor()
    await studioPage.getByRole('navigation', {name: 'Song library'}).getByRole('link', {name: 'Recently played'}).click()
    await studioPage.getByRole('heading', {name: 'Recently played', exact: true}).waitFor()

    await studioPage.goto(base + '/flash-cards/note-math')
    await studioPage.evaluate(() => {
      window.cardNotes = []
      window.cancelledCardNotes = 0
      const {start, stop} = OscillatorNode.prototype
      const notes = new WeakMap()
      OscillatorNode.prototype.start = function(time) {
        const note = {pitch: Math.round(69 + 12 * Math.log2(this.frequency.value / 440)), time}
        notes.set(this, note)
        window.cardNotes.push(note)
        return start.call(this, time)
      }
      OscillatorNode.prototype.stop = function(time) {
        if (time !== undefined) notes.get(this).end = time
        else window.cancelledCardNotes++
        return stop.call(this, time)
      }
    })
    const openPitches = [40, 45, 50, 55, 59, 64]
    const intervalSteps = {2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11}
    async function checkPlayback(pitches, sequential = false) {
      if (pitches.length) await studioPage.waitForFunction(count => window.cardNotes.length >= count, pitches.length)
      const played = await studioPage.evaluate(() => window.cardNotes.splice(0))
      assert.deepEqual(played.map(note => note.pitch), pitches)
      // Oscillator stop includes the piano voice's 140ms release tail.
      const scheduledDuration = sequential ? .66 : 1.06
      for (const note of played) assert.ok(Math.abs(note.end - note.time - scheduledDuration) < .001, 'answer note duration')
      if (sequential) assert.ok(Math.abs(played[1].time - played[0].time - .62) < .001, 'interval note spacing')
      else if (pitches.length) assert.equal(new Set(played.map(note => note.time)).size, 1, 'chord notes start together')
    }
    const exercise = studioPage.getByRole('combobox', {name: 'Flash card exercise'})
    const instrument = studioPage.getByRole('combobox', {name: 'Flash card instrument'})
    const muteAudio = studioPage.getByRole('button', {name: 'Mute answer audio', exact: true})
    const card = studioPage.locator('[class*="card_row"] > div').first()
    const currentInterval = async () => intervalSteps[(await card.innerText()).match(/^([2-7]) of D/)[1]]
    const skip = studioPage.getByRole('button', {name: 'Skip', exact: true})
    const answers = studioPage.locator('[class*="card_options"] > button')
    const answerWidths = () => answers.evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().width))
    async function skipCard(expectedAnswers) {
      await skip.waitFor()
      const before = await card.elementHandle()
      await skip.click()
      await studioPage.waitForFunction(previous => !previous.isConnected, before)
      assert.equal(await answers.count(), expectedAnswers)
      assert.ok(new Set(await answerWidths()).size <= 1, 'answer buttons use equal widths')
    }
    await skipCard(12)
    await checkPlayback([])
    const semitones = await currentInterval()
    const previousNoteCard = await card.elementHandle()
    assert.equal(await muteAudio.getAttribute('aria-pressed'), 'false')
    await answers.nth((2 + semitones) % 12).click()
    await checkPlayback([62, 62 + semitones], true)
    await muteAudio.click()
    assert.equal(await muteAudio.getAttribute('aria-pressed'), 'true')
    assert.equal(await studioPage.evaluate(() => window.cancelledCardNotes), 2, 'muting cancels playing and queued notes')
    await studioPage.waitForFunction(previous => !previous.isConnected, previousNoteCard)
    const mutedCard = await card.elementHandle()
    const mutedInterval = await currentInterval()
    await answers.nth((2 + mutedInterval) % 12).click()
    await studioPage.waitForFunction(previous => !previous.isConnected, mutedCard)
    await checkPlayback([])
    await studioPage.setViewportSize({width: 390, height: 844})
    await studioPage.screenshot({path: path.join(out, 'flash-card-muted-mobile.png')})
    await studioPage.setViewportSize({width: 1280, height: 850})
    await muteAudio.click()
    const noteMathWidth = (await answerWidths())[0]
    const cardStyle = await card.evaluate(element => {
      const style = getComputedStyle(element)
      return [parseFloat(style.borderTopLeftRadius), style.boxShadow]
    })
    assert.ok(cardStyle[0] > 5)
    assert.notEqual(cardStyle[1], 'none')
    await studioPage.screenshot({path: path.join(out, 'flash-card-note-math.png')})
    const settingsButton = studioPage.getByRole('button', {name: 'Settings', exact: true})
    assert.equal(await settingsButton.locator('svg path').getAttribute('transform'), null)
    const flashSettings = studioPage.getByRole('dialog', {name: 'Settings'})
    await settingsButton.click()
    assert.equal(await flashSettings.getByRole('checkbox', {name: 'Virtual MIDI Keyboard'}).count(), 0)
    await flashSettings.getByRole('button', {name: 'Close settings'}).click()
    assert.deepEqual(await instrument.locator('option').allTextContents(), ['Notes', 'Guitar', 'Piano'])
    const promptBeforePiano = await card.innerText()
    await instrument.selectOption('piano')
    await studioPage.waitForURL(base + '/flash-cards/note-math?instrument=piano')
    const pianoAnswers = studioPage.getByRole('group', {name: 'Piano answers'})
    await pianoAnswers.waitFor()
    assert.equal(await answers.count(), 0)
    assert.equal(await card.innerText(), promptBeforePiano, 'switching inputs keeps the current card')
    await assertKeyboardFits(pianoAnswers, 'button[data-note]', 24)
    await studioPage.screenshot({path: path.join(out, 'flash-card-piano-desktop.png')})
    await studioPage.setViewportSize({width: 390, height: 844})
    await assertKeyboardFits(pianoAnswers, 'button[data-note]', 24)
    await studioPage.screenshot({path: path.join(out, 'flash-card-piano-mobile.png')})

    const pianoCard = await card.elementHandle()
    await pianoAnswers.getByRole('button', {name: 'D4', exact: true}).press('Space')
    assert.ok(await pianoCard.evaluate(previous => previous.isConnected), 'the root is an incorrect piano answer')
    await checkPlayback([])
    const steps = intervalSteps[(await card.innerText()).match(/^(\d) of D/)[1]]
    const targetKey = pianoAnswers.getByRole('button').nth(12 + (2 + steps) % 12)
    const keyBounds = await targetKey.boundingBox()
    const touch = await studio.newCDPSession(studioPage)
    await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{
      x: keyBounds.x + keyBounds.width / 2, y: keyBounds.y + keyBounds.height * .85,
    }]})
    await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []})
    await touch.detach()
    await studioPage.waitForFunction(previous => !previous.isConnected, pianoCard)
    await checkPlayback([62, 62 + steps], true)
    await skipCard(0)
    await checkPlayback([])
    await studioPage.setViewportSize({width: 1280, height: 850})

    await muteAudio.click()
    await exercise.selectOption('chord-identification')
    await studioPage.waitForURL(base + '/flash-cards/chord-identification?instrument=piano')
    const pianoPrompt = card.getByRole('group', {name: /Two-octave piano/})
    await pianoPrompt.waitFor()
    assert.equal(await muteAudio.getAttribute('aria-pressed'), 'true', 'mute follows the exercise switch')
    await instrument.selectOption('')
    await studioPage.waitForURL(base + '/flash-cards/chord-identification')
    await answers.first().click()
    await skipCard(7)
    assert.equal((await answerWidths())[0], noteMathWidth)
    await settingsButton.click()
    await flashSettings.getByRole('button', {name: 'Select all key signatures', exact: true}).click()
    assert.equal(await flashSettings.locator('input[type="checkbox"]:checked').count(), 12)
    await flashSettings.getByRole('button', {name: 'Deselect all key signatures'}).click()
    assert.equal(await flashSettings.locator('input[type="checkbox"]:checked').count(), 0)
    await flashSettings.getByRole('button', {name: 'Close settings'}).click()
    await studioPage.getByRole('status').filter({hasText: 'Select at least one key signature'}).waitFor()
    assert.equal(await skip.count(), 0)
    await settingsButton.click()
    await flashSettings.getByRole('checkbox', {name: 'Gb', exact: true}).check()
    await studioPage.screenshot({path: path.join(out, 'flash-card-settings.png')})
    await flashSettings.getByRole('button', {name: 'Close settings'}).click()
    await studioPage.setViewportSize({width: 390, height: 844})
    await skip.waitFor()
    const staffLines = card.locator('[class*="staff_lines"] > div')
    assert.equal(await staffLines.count(), 5)
    for (const line of await staffLines.all()) assert.ok((await line.boundingBox()).width > 180)
    const notation = await card.locator('img').evaluateAll(images => images.map(img => img.getBoundingClientRect().right))
    const cardBounds = await card.boundingBox()
    assert.ok(notation.every(right => right <= cardBounds.x + cardBounds.width))
    assert.ok(await studioPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await studioPage.screenshot({path: path.join(out, 'flash-card-chord-mobile.png')})
    const staffNotes = card.locator('[data-midi-note]')
    async function findStaffCard(noteNames) {
      for (let attempt = 0; attempt < 24; attempt++) {
        await skipCard(7)
        const notes = await staffNotes.evaluateAll(elements => elements.map(note => note.dataset.note.replace(/\d+$/, '')))
        if (notes.join(',') === noteNames.join(',')) return
      }
      assert.fail(`Expected the staff to spell ${noteNames.join(', ')}`)
    }

    async function checkStaffAlignment() {
      await staffNotes.locator('img[class*="primary"]').evaluateAll(images => Promise.all(images.map(img => img.decode())))
      const geometry = await card.evaluate(prompt => {
        const staff = prompt.querySelector('[class*="g_staff"]')
        const staffBox = staff.getBoundingClientRect()
        const cardBox = prompt.getBoundingClientRect()
        const ledgerNumbers = [...staff.querySelectorAll('[class*="ledger_line"]')].map(line => {
          const box = line.getBoundingClientRect()
          return Math.round((box.top + box.height / 2 - staffBox.top) * 8 / staffBox.height)
        })
        const noteGeometry = [...staff.querySelectorAll('[data-midi-note]')].map(note => {
          const [, letter, octave] = note.dataset.note.match(/^([A-G])[b#]?(\d+)$/)
          const step = 45 - (Number(octave) * 7 + 'CDEFGAB'.indexOf(letter))
          const box = note.querySelector('img').getBoundingClientRect()
          const centerError = box.top + box.height / 2 - (staffBox.top + step * staffBox.height / 8)
          return {step, centerError, fitsCard: box.top >= cardBox.top && box.bottom <= cardBox.bottom}
        })
        return {ledgerNumbers, noteGeometry}
      })
      const expectedLedgers = new Set()
      for (const note of geometry.noteGeometry) {
        assert.ok(Math.abs(note.centerError) < 1.5, 'notehead center is aligned with its written pitch')
        assert.ok(note.fitsCard, 'notehead stays inside the card')
        for (let step = -2; step >= note.step; step -= 2) expectedLedgers.add(step)
        for (let step = 10; step <= note.step; step += 2) expectedLedgers.add(step)
      }
      assert.deepEqual(new Set(geometry.ledgerNumbers), expectedLedgers)
    }

    await findStaffCard(['Cb', 'Eb', 'Gb'])
    await checkStaffAlignment()
    const beforeFlat = await card.elementHandle()
    await studioPage.getByRole('button', {name: 'B', exact: true}).click()
    await studioPage.getByRole('button', {name: 'Major', exact: true}).click()
    await studioPage.waitForFunction(previous => !previous.isConnected, beforeFlat)
    await checkPlayback([])
    await muteAudio.click()

    // Use C major to give both ledger directions consistent coverage. Root
    // position supplies C5, and inversions reach A6 and higher.
    await settingsButton.click()
    await flashSettings.getByRole('button', {name: 'Deselect all key signatures'}).click()
    await flashSettings.getByRole('checkbox', {name: 'C', exact: true}).check()
    await flashSettings.getByRole('button', {name: 'Close settings'}).click()

    async function checkLedgerLines(side) {
      for (let attempt = 0; attempt < 32; attempt++) {
        await skipCard(7)
        const lines = await card.locator('[class*="ledger_line"]').evaluateAll((elements, direction) => elements.flatMap(line => {
          const bounds = line.getBoundingClientRect()
          const staff = line.parentElement.getBoundingClientRect()
          const prompt = line.closest('[class*="flash_card"]').getBoundingClientRect()
          const above = bounds.bottom <= staff.top
          const below = bounds.top >= staff.bottom
          if (!(direction === 'above' ? above : below)) return []
          return [{width: bounds.width, height: bounds.height, fitsCard: bounds.top >= prompt.top && bounds.bottom <= prompt.bottom}]
        }), side)
        if (!lines.length) continue
        assert.ok(lines.every(line => line.width > 0 && line.height > 0 && line.fitsCard), `ledger lines ${side} the staff are visible inside the card`)
        await checkStaffAlignment()
        await studioPage.screenshot({path: path.join(out, `flash-card-ledger-${side}.png`)})
        await studioPage.setViewportSize({width: 1280, height: 850})
        await checkStaffAlignment()
        await studioPage.screenshot({path: path.join(out, `flash-card-ledger-${side}-desktop.png`)})
        await studioPage.setViewportSize({width: 390, height: 844})
        return
      }
      assert.fail(`Expected a ledger line ${side} the staff`)
    }

    const answerInput = studioPage.getByRole('combobox', {name: 'Chord answer input'})
    const checkChord = studioPage.getByRole('button', {name: 'Check chord', exact: true})
    const clearChord = studioPage.getByRole('button', {name: 'Clear', exact: true})
    const pianoInput = studioPage.getByRole('group', {name: /Two-octave piano/})
    async function selectPianoVoicing(pitches) {
      for (const pitch of pitches) await pianoInput.locator(`button[data-pitch="${pitch}"]`).click()
    }
    async function submitVoicing(expectedSound) {
      const previous = await card.elementHandle()
      await checkChord.click()
      await studioPage.waitForFunction(element => !element.isConnected, previous)
      await checkPlayback(expectedSound)
      assert.equal(await checkChord.isDisabled(), true, 'advancing clears the entered chord')
    }

    await findStaffCard(['D', 'F', 'A'])
    await instrument.selectOption('')
    await answerInput.selectOption('piano')
    await pianoInput.waitFor()
    assert.equal(await staffNotes.count(), 3)
    assert.equal(await answers.count(), 0)
    await assertKeyboardFits(pianoInput, 'button[data-pitch]', 25)
    assert.equal(await checkChord.isDisabled(), true)
    await selectPianoVoicing([50, 53])
    await checkChord.click()
    await studioPage.getByRole('status').filter({hasText: 'Check the chord tones.'}).waitFor()
    await checkPlayback([])
    await clearChord.click()
    assert.equal(await pianoInput.getByRole('button', {pressed: true}).count(), 0)
    assert.equal(await checkChord.isDisabled(), true)
    await selectPianoVoicing([57, 62, 65])
    await studioPage.screenshot({path: path.join(out, 'flash-card-staff-piano-input.png')})
    await submitVoicing([62, 65, 69])

    await answerInput.selectOption('')
    await findStaffCard(['D', 'F', 'A'])
    await answerInput.selectOption('guitar')
    const guitarInput = studioPage.getByRole('region', {name: 'Guitar fretboard'})
    await guitarInput.waitFor()
    assert.equal(await staffNotes.count(), 3)
    assert.ok(await guitarInput.evaluate(board => board.scrollWidth <= board.clientWidth), 'answer fretboard fits on mobile')
    for (const fret of [/^D open,/, /^G fret 2,/, /^B fret 3,/, /^High E fret 1,/]) {
      await guitarInput.getByRole('button', {name: fret}).click()
    }
    assert.equal(await guitarInput.getByRole('button', {pressed: true}).count(), 4)
    await studioPage.screenshot({path: path.join(out, 'flash-card-staff-guitar-input.png')})
    await submitVoicing([62, 65, 69])
    await answerInput.selectOption('')

    await findStaffCard(['D', 'F', 'A'])
    await studioPage.setViewportSize({width: 1280, height: 850})
    await checkStaffAlignment()
    await studioPage.screenshot({path: path.join(out, 'flash-card-d-minor-desktop.png')})
    async function checkPianoPrompt(expectedPitches) {
      await pianoPrompt.waitFor()
      await assertKeyboardFits(pianoPrompt, '[data-pitch]', 25)
      const highlighted = pianoPrompt.getByRole('img', {name: /highlighted/})
      assert.deepEqual(await highlighted.evaluateAll(keys => keys.map(key => Number(key.dataset.pitch))), expectedPitches)
      assert.equal(await pianoPrompt.getByRole('button').count(), 0, 'Piano is a display in this exercise')
      assert.equal(await answers.count(), 7)
    }
    await instrument.selectOption('piano')
    await checkPianoPrompt([62, 65, 69])
    assert.equal(await answerInput.count(), 0)
    assert.deepEqual(await pianoPrompt.getByRole('img', {name: /highlighted/}).allTextContents(), ['D4', 'F4', 'A4'])
    await studioPage.screenshot({path: path.join(out, 'flash-card-chord-piano-desktop.png')})
    const beforeMinor = await card.elementHandle()
    await studioPage.getByRole('button', {name: 'D', exact: true}).click()
    await studioPage.getByRole('button', {name: 'Major', exact: true}).click()
    assert.ok(await beforeMinor.evaluate(previous => previous.isConnected), 'wrong quality stays on the same chord')
    await checkPlayback([])
    await studioPage.getByRole('button', {name: 'D', exact: true}).click()
    await studioPage.getByRole('button', {name: 'Minor', exact: true}).click()
    await studioPage.waitForFunction(previous => !previous.isConnected, beforeMinor)
    await checkPlayback([62, 65, 69])
    await instrument.selectOption('')
    await studioPage.setViewportSize({width: 390, height: 844})

    await checkLedgerLines('below')
    await settingsButton.click()
    await flashSettings.getByRole('checkbox', {name: 'Enabled'}).check()
    await flashSettings.getByRole('button', {name: 'Close settings'}).click()
    await checkLedgerLines('above')
    const pitchedInversion = () => staffNotes.evaluateAll(notes => notes.map(note => Number(note.dataset.midiNote)))
    const invertedChord = await pitchedInversion()
    const classes = invertedChord.map(pitch => pitch % 12)
    const [targetBass, alternateBass, topTone] = classes
    await answerInput.selectOption('piano')
    await selectPianoVoicing([48 + alternateBass, 60 + targetBass, 60 + topTone])
    await checkChord.click()
    await studioPage.getByRole('status').filter({hasText: 'Match the lowest note on the staff.'}).waitFor()
    await checkPlayback([])
    await clearChord.click()
    await selectPianoVoicing([48 + targetBass, 60 + alternateBass, 60 + topTone])
    await submitVoicing(invertedChord)
    await answerInput.selectOption('')
    await checkLedgerLines('above')
    const inversionPitches = await pitchedInversion()
    await instrument.selectOption('piano')
    await checkPianoPrompt(inversionPitches)
    await studioPage.screenshot({path: path.join(out, 'flash-card-chord-piano-mobile.png')})

    assert.deepEqual(await exercise.locator('option').allTextContents(), ['Note Math', 'Chord Identification'])
    assert.deepEqual(await instrument.locator('option').allTextContents(), ['Staff', 'Guitar', 'Piano'])
    await instrument.selectOption('guitar')
    assert.equal(await answerInput.count(), 0)
    const diagram = card.getByRole('img', {name: /^Guitar chord:/})
    const shape = await diagram.getAttribute('aria-label')
    assert.equal(await card.locator('[class*="staff_lines"]').count(), 0)
    assert.equal(await card.getByLabel('Copy chord diagram').count(), 0)
    await studioPage.screenshot({path: path.join(out, 'flash-card-guitar-chord-mobile.png')})
    const guitarPitches = shape.split(': ')[1].split(', ').flatMap((string, index) => {
      if (string.includes('muted')) return []
      return [openPitches[index] + Number(string.match(/fret (\d+)/)?.[1] ?? 0)]
    })
    const pitchClasses = guitarPitches.map(pitch => pitch % 12)
    const triads = {'0,4,7': 'M', '0,3,7': 'm', '0,3,6': 'dim'}
    const root = pitchClasses.find(pitch => triads[[...new Set(pitchClasses.map(p => (p - pitch + 12) % 12))].sort().join(',')])
    const quality = triads[[...new Set(pitchClasses.map(p => (p - root + 12) % 12))].sort().join(',')]
    const rootName = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][root]
    const beforeChord = await card.elementHandle()
    await studioPage.getByRole('button', {name: rootName[0], exact: true}).click()
    if (rootName.endsWith('#')) await studioPage.getByRole('button', {name: '♯', exact: true}).click()
    await studioPage.getByRole('button', {name: {M: 'Major', m: 'Minor', dim: 'Diminished'}[quality], exact: true}).click()
    await studioPage.waitForFunction(previous => !previous.isConnected, beforeChord)
    await checkPlayback(guitarPitches)

    await exercise.selectOption('note-math')
    await studioPage.waitForURL(base + '/flash-cards/note-math?instrument=guitar')
    assert.deepEqual(await instrument.locator('option').allTextContents(), ['Notes', 'Guitar', 'Piano'])
    const quizFretboard = studioPage.getByRole('region', {name: 'Guitar fretboard'})
    const fretButtons = quizFretboard.getByRole('button')
    await quizFretboard.waitFor()
    assert.equal(await answers.count(), 0)
    assert.equal(await fretButtons.count(), 78)
    assert.ok(await quizFretboard.evaluate(board => board.scrollWidth <= board.clientWidth))
    const rootPosition = quizFretboard.getByRole('button', {name: /root D(?:,|$)/})
    const rootCell = Number(await rootPosition.getAttribute('data-position'))
    const markedPitch = openPitches[5 - Math.floor(rootCell / 13)] + rootCell % 13
    await rootPosition.focus()
    await rootPosition.press((await rootPosition.getAttribute('aria-label')).includes('fret 12') ? 'ArrowLeft' : 'ArrowRight')
    assert.equal(await rootPosition.evaluate(button => button === document.activeElement), false)
    await rootPosition.click()
    assert.equal(await rootPosition.getAttribute('aria-disabled'), 'true')
    await checkPlayback([])
    const interval = (await card.innerText()).match(/^(\d) of D/)[1]
    const target = (2 + intervalSteps[interval]) % 12
    const fret = (target - openPitches[5] % 12 + 12) % 12
    const beforeNote = await card.elementHandle()
    await quizFretboard.getByRole('button', {name: `High E ${fret ? `fret ${fret}` : 'open'}`, exact: true}).click()
    await studioPage.waitForFunction(previous => !previous.isConnected, beforeNote)
    await checkPlayback([markedPitch, openPitches[5] + fret], true)
    await skipCard(0)
    await checkPlayback([])
    assert.ok(await studioPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await studioPage.screenshot({path: path.join(out, 'flash-card-guitar-note-mobile.png')})
    await studioPage.setViewportSize({width: 1280, height: 850})
    await studioPage.goto(base + '/flash-cards/guitar')
    await studioPage.waitForURL(base + '/flash-cards/note-math?instrument=guitar')
    await quizFretboard.waitFor()
    await studioPage.screenshot({path: path.join(out, 'flash-card-guitar-note-desktop.png')})
    await instrument.selectOption('')
    assert.equal(await quizFretboard.count(), 0)
    assert.equal(await answers.count(), 12)
    await studioPage.goto(base + '/flash-cards/note-math?instrument=piano')
    await pianoAnswers.waitFor()
    assert.equal(await instrument.inputValue(), 'piano')
    await studioPage.goto(base + '/flash-cards/chord-identification?instrument=piano')
    await pianoPrompt.waitFor()
    assert.equal(await instrument.inputValue(), 'piano')
    await muteAudio.click()
    await studioPage.reload()
    assert.equal(await muteAudio.getAttribute('aria-pressed'), 'true', 'the browser remembers mute on reload')
    await studioPage.getByRole('link', {name: 'Guitar Tab', exact: true}).click()
    await studioPage.waitForURL(base + '/guitar-tab')
    const tabEditor = studioPage.getByRole('region', {name: 'Guitar tab editor'})
    assert.equal(await tabEditor.getByRole('button', {name: 'Google Drive', exact: true}).count(), 0)
    const highE = tabEditor.getByRole('textbox', {name: 'Measure 1, High E string, step 1', exact: true})
    const bString = tabEditor.getByRole('textbox', {name: 'Measure 1, B string, step 1', exact: true})
    await tabEditor.getByRole('textbox', {name: 'Tab title'}).fill('Tab draft')
    await highE.fill('12')
    await highE.press('ArrowDown')
    assert.ok(await bString.evaluate(input => input === document.activeElement))
    await bString.fill('25')
    await tabEditor.getByRole('alert').filter({hasText: 'Frets must be between 0 and 24.'}).waitFor()
    const downloadTab = tabEditor.getByRole('button', {name: 'Download tab', exact: true})
    assert.equal(await downloadTab.isDisabled(), true)
    await bString.fill('0')
    await tabEditor.getByRole('button', {name: 'Add measure', exact: true}).click()
    const secondMeasure = tabEditor.getByRole('textbox', {name: 'Measure 2, Low E string, step 8', exact: true})
    await secondMeasure.fill('24')
    await studioPage.reload()
    assert.equal(await tabEditor.getByRole('textbox', {name: 'Tab title'}).inputValue(), 'Tab draft')
    assert.equal(await highE.inputValue(), '12')
    assert.equal(await secondMeasure.inputValue(), '24')
    const previewButton = tabEditor.getByRole('button', {name: 'Preview', exact: true})
    const preview = tabEditor.getByRole('region', {name: 'Tab preview', exact: true})
    await previewButton.click()
    const formatted = preview.locator('pre')
    await formatted.waitFor()
    await highE.fill('11')
    assert.match(await formatted.textContent(), /e[|]11-/)
    await highE.fill('25')
    await preview.getByText('Fix the highlighted frets to see the preview.').waitFor()
    assert.equal(await formatted.count(), 0)
    await highE.fill('12')
    const download = studioPage.waitForEvent('download')
    await downloadTab.click()
    const exported = await download
    assert.equal(exported.suggestedFilename(), 'guitar-tab.txt')
    const written = fs.readFileSync(await exported.path(), 'utf8').trimEnd().split('\n')
    assert.equal((await formatted.textContent()).trimEnd(), written.join('\n'))
    assert.equal(written[0], 'Tab draft')
    assert.equal(written[2], 'e|12-' + '-'.repeat(21) + '|' + '-'.repeat(24) + '|')
    assert.equal(written[3], 'B|0--' + '-'.repeat(21) + '|' + '-'.repeat(24) + '|')
    assert.equal(written[7], 'E|' + '-'.repeat(24) + '|' + '-'.repeat(21) + '24-|')
    await studioPage.screenshot({path: path.join(out, 'guitar-tab-desktop.png')})
    await studioPage.setViewportSize({width: 320, height: 844})
    assert.ok(await studioPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await studioPage.screenshot({path: path.join(out, 'guitar-tab-mobile.png')})
    assert.ok(await formatted.evaluate(pre => pre.scrollWidth > pre.clientWidth), 'wide preview scrolls inside its panel')
    await tabEditor.getByRole('button', {name: 'Hide preview'}).click()
    await preview.waitFor({state: 'hidden'})
    studioPage.once('dialog', dialog => dialog.dismiss())
    await tabEditor.getByRole('button', {name: 'New tab', exact: true}).click()
    assert.equal(await secondMeasure.inputValue(), '24')
    studioPage.once('dialog', dialog => dialog.accept())
    await tabEditor.getByRole('button', {name: 'New tab', exact: true}).click()
    assert.equal(await highE.inputValue(), '')
    assert.equal(await secondMeasure.count(), 0)

    // Google endpoints are intercepted. This exercises both editor workflows
    // without sending any data to a real Google account.
    await studioPage.goto(base + '/chord-sheet')
    await studioPage.getByRole('textbox', {name: 'Song title', exact: true}).waitFor()
    assert.equal(await studioPage.getByRole('button', {name: 'Google Drive', exact: true}).count(), 0)
    await studio.addCookies([{name: 'driveFixture', value: '1', url: base}, {name: 'signedIn', value: '1', url: base}])
    await studio.route('https://accounts.google.com/o/oauth2/v2/auth?state=drive-browser', route => route.fulfill({
      status: 302, headers: {Location: base + '/auth/google/callback?state=drive-browser'},
    }))
    const driveFiles = []
    let expireDriveRequest = false
    await studio.route(/^https:\/\/www[.]googleapis[.]com\/(?:upload\/)?drive\/v3\/files/, async route => {
      const request = route.request()
      const url = new URL(request.url())
      const cors = {'access-control-allow-origin': base, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST'}
      if (request.method() === 'OPTIONS') return route.fulfill({status: 204, headers: cors})
      assert.equal(request.headers().authorization, 'Bearer browser-test')
      if (request.method() === 'POST') {
        const boundary = request.headers()['content-type'].split('boundary=')[1]
        const [, metadataPart, dataPart] = boundary ? request.postData().split(`--${boundary}`) : []
        const metadata = boundary ? JSON.parse(metadataPart.split('\r\n\r\n')[1]) : request.postDataJSON()
        const data = boundary ? dataPart.slice(dataPart.indexOf('\r\n\r\n') + 4, -2) : ''
        const id = String(driveFiles.length + 1)
        driveFiles.push({id, ...metadata, data, size: String(Buffer.byteLength(data))})
        return route.fulfill({headers: cors, json: {id}})
      }
      const id = url.pathname.split('/').at(-1)
      if (url.searchParams.get('alt') === 'media') {
        if (expireDriveRequest) {
          expireDriveRequest = false
          return route.fulfill({status: 401, headers: cors, json: {error: 'expired'}})
        }
        const file = driveFiles.find(file => file.id === id)
        return route.fulfill({headers: cors, contentType: file.mimeType, body: file.data})
      }
      const query = url.searchParams.get('q')
      const [, key, value] = query.match(/key='([^']+)' and value='([^']+)'/)
      const parent = query.match(/'([^']+)' in parents/)?.[1]
      return route.fulfill({headers: cors, json: {files: driveFiles.filter(file =>
        file.appProperties[key] === value && (!parent || file.parents.includes(parent)))
        .map(({id, name, mimeType, size}) => ({id, name, mimeType, size}))}})
    })
    const openDrive = async (first = false) => {
      await studioPage.getByRole('button', {name: 'Google Drive', exact: true}).click()
      const dialog = studioPage.getByRole('dialog', {name: 'Google Drive'})
      if (first) await dialog.getByRole('button', {name: 'Connect Google Drive'}).click()
      await dialog.getByRole('button', {name: 'Save a copy to Drive'}).waitFor()
      return dialog
    }
    await studioPage.goto(base + '/chord-sheet')
    const sheetTitle = studioPage.getByRole('textbox', {name: 'Song title', exact: true})
    await sheetTitle.fill('Drive sheet')
    const sheetSource = studioPage.getByRole('textbox', {name: 'Chords and lyrics'})
    await sheetSource.fill('{voicing: Dm:verse = x-x-0-2-3-1}\n[Dm:verse] Práctica\n')
    await studioPage.getByRole('tab', {name: 'Practice', exact: true}).click()
    const transpose = studioPage.getByRole('combobox', {name: 'Transpose'})
    await transpose.selectOption('2')
    await studioPage.getByRole('tab', {name: 'Create', exact: true}).click()
    let drive = await openDrive(true)
    await drive.getByRole('button', {name: 'Save a copy to Drive'}).click()
    await drive.getByRole('button', {name: 'Drive sheet.txt', exact: true}).waitFor()
    const rootFolder = driveFiles.find(file => file.name === 'Napland Music Tools Saves')
    const chordFolder = driveFiles.find(file => file.name === 'Chord Sheets')
    assert.deepEqual(chordFolder.parents, [rootFolder.id])
    const sheetFile = driveFiles.find(file => file.name === 'Drive sheet.txt')
    assert.deepEqual(sheetFile.parents, [chordFolder.id])
    assert.equal(sheetFile.mimeType, 'text/plain')
    const writtenSheet = '{voicing: Em:verse = x-x-2-4-5-3}\n[Em:verse] Práctica\n'
    assert.equal(sheetFile.data, '{title: Drive sheet}\n' + writtenSheet)
    const readme = driveFiles.find(file => file.name === 'readme.txt')
    assert.deepEqual(readme.parents, [rootFolder.id])
    assert.match(readme.data, /Napland Music Tools/)
    await studioPage.screenshot({path: path.join(out, 'google-drive-sheet-library.png'), animations: 'disabled'})
    await drive.getByRole('button', {name: 'Close', exact: true}).click()
    await sheetTitle.fill('Temporary sheet')
    drive = await openDrive()
    expireDriveRequest = true
    const refreshBeforeOpen = driveRefreshes
    studioPage.once('dialog', dialog => dialog.accept())
    await drive.getByRole('button', {name: 'Drive sheet.txt', exact: true}).click()
    await drive.waitFor({state: 'detached'})
    assert.equal(await sheetTitle.inputValue(), 'Drive sheet')
    assert.equal(await sheetSource.inputValue(), writtenSheet)
    await studioPage.getByRole('tab', {name: 'Practice', exact: true}).click()
    assert.equal(await transpose.inputValue(), '0')
    await studioPage.getByRole('tab', {name: 'Create', exact: true}).click()
    assert.equal(driveRefreshes, refreshBeforeOpen + 1)
    driveFiles.push({...sheetFile, id: 'legacy-sheet', name: 'Legacy sheet.json', mimeType: 'application/json',
      data: JSON.stringify({version: 1, sheets: [{id: 'drive', title: 'Legacy sheet', source: '[Dm] Legacy', shift: 1, flats: true}]})})
    drive = await openDrive()
    studioPage.once('dialog', dialog => dialog.accept())
    await drive.getByRole('button', {name: 'Legacy sheet.json', exact: true}).click()
    await drive.waitFor({state: 'detached'})
    assert.equal(await sheetTitle.inputValue(), 'Legacy sheet')
    assert.equal(await sheetSource.inputValue(), '[Dm] Legacy')

    await studioPage.goto(base + '/guitar-tab')
    const driveTabTitle = tabEditor.getByRole('textbox', {name: 'Tab title'})
    await driveTabTitle.fill('Drive tab')
    await highE.fill('12')
    await tabEditor.getByRole('button', {name: 'Add measure', exact: true}).click()
    await secondMeasure.fill('24')
    for (let i = 0; i < 3; i++) await tabEditor.getByRole('button', {name: 'Add measure', exact: true}).click()
    const fifthMeasure = tabEditor.getByRole('textbox', {name: 'Measure 5, B string, step 3', exact: true})
    await fifthMeasure.fill('0')
    await previewButton.click()
    const expectedTabText = await formatted.textContent()
    drive = await openDrive()
    assert.equal(await drive.getByRole('button', {name: 'Drive sheet.txt', exact: true}).count(), 0)
    await drive.getByRole('button', {name: 'Save a copy to Drive'}).click()
    await drive.getByRole('button', {name: 'Drive tab.txt', exact: true}).waitFor()
    const tabFolder = driveFiles.find(file => file.name === 'Guitar Tabs')
    const tabFile = driveFiles.find(file => file.name === 'Drive tab.txt')
    assert.deepEqual(tabFolder.parents, [rootFolder.id])
    assert.deepEqual(tabFile.parents, [tabFolder.id])
    assert.equal(tabFile.mimeType, 'text/plain')
    assert.equal(tabFile.data, expectedTabText)
    await studioPage.screenshot({path: path.join(out, 'google-drive-tab-mobile.png'), animations: 'disabled'})
    await studioPage.setViewportSize({width: 1280, height: 850})
    await studioPage.screenshot({path: path.join(out, 'google-drive-tab-desktop.png'), animations: 'disabled'})
    await drive.getByRole('button', {name: 'Close', exact: true}).click()
    await highE.fill('25')
    drive = await openDrive()
    assert.ok(await drive.getByRole('button', {name: 'Save a copy to Drive'}).isDisabled())
    const savedTab = drive.getByRole('button', {name: 'Drive tab.txt', exact: true})
    const tabData = tabFile.data
    tabFile.data = tabData.replace('12-', '99-')
    await savedTab.click()
    await drive.getByRole('alert').filter({hasText: 'Choose a valid Drive guitar tab.'}).waitFor()
    assert.equal(await highE.inputValue(), '25')
    tabFile.data = tabData
    const discardPrompt = studioPage.waitForEvent('dialog')
    studioPage.once('dialog', dialog => dialog.dismiss())
    await savedTab.click()
    await discardPrompt
    assert.equal(await highE.inputValue(), '25')
    studioPage.once('dialog', dialog => dialog.accept())
    await savedTab.click()
    await drive.waitFor({state: 'detached'})
    await studioPage.reload()
    assert.equal(await driveTabTitle.inputValue(), 'Drive tab')
    assert.equal(await highE.inputValue(), '12')
    assert.equal(await secondMeasure.inputValue(), '24')
    assert.equal(await fifthMeasure.inputValue(), '0')
    const legacyMeasure = Array.from({length: 6}, () => Array(8).fill(''))
    legacyMeasure[0][0] = '7'
    driveFiles.push({...tabFile, id: 'legacy-tab', name: 'Renamed legacy tab', mimeType: 'application/json',
      data: JSON.stringify({format: 'napland-guitar-tab', version: 1, title: 'Legacy tab', measures: [legacyMeasure]})})
    drive = await openDrive()
    studioPage.once('dialog', dialog => dialog.accept())
    await drive.getByRole('button', {name: 'Renamed legacy tab', exact: true}).click()
    await drive.waitFor({state: 'detached'})
    assert.equal(await driveTabTitle.inputValue(), 'Legacy tab')
    assert.equal(await highE.inputValue(), '7')

    await studioPage.goto(base + '/new-song')
    const songCode = studioPage.getByPlaceholder('Type some LML')
    await songCode.fill('d5')
    const songTitle = studioPage.locator('input[name="song[title]"]')
    await songTitle.fill('Drive song')
    drive = await openDrive()
    assert.equal(await drive.getByRole('button', {name: 'Drive sheet.txt', exact: true}).count(), 0)
    await drive.getByRole('button', {name: 'Save a copy to Drive'}).click()
    await drive.getByRole('button', {name: 'Drive song.json', exact: true}).waitFor()
    await drive.getByRole('button', {name: 'Close', exact: true}).click()
    await songCode.fill('e5')
    drive = await openDrive()
    studioPage.once('dialog', dialog => dialog.accept())
    await drive.getByRole('button', {name: 'Drive song.json', exact: true}).click()
    await drive.waitFor({state: 'detached'})
    assert.equal(await songCode.inputValue(), 'd5')
    const playAlongFolder = driveFiles.find(file => file.name === 'Play Along')
    assert.deepEqual(playAlongFolder.parents, [rootFolder.id])
    assert.deepEqual(driveFiles.find(file => file.name === 'Drive song.json').parents, [playAlongFolder.id])
    assert.equal(driveFiles.filter(file => file.name === 'readme.txt').length, 1)
    assert.equal(driveStarts, 1, 'reopening Drive and navigating across tools does not prompt again')

    await studio.close()

    const prd = await browser.newContext()
    await prd.addCookies([{name: 'guitarTab', value: 'off', url: base}])
    const prdPage = await prd.newPage()
    await prdPage.goto(base + '/guitar-tab')
    await prdPage.getByRole('heading', {name: 'Not found'}).waitFor()
    assert.equal(await prdPage.getByRole('link', {name: 'Guitar Tab', exact: true}).count(), 0)
    assert.equal(await prdPage.getByRole('region', {name: 'Guitar tab editor'}).count(), 0)
    await prd.close()

    const context = await browser.newContext({viewport: {width: 1280, height: 900}})
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message))
    const original = base + '/feedback?filter=scroll#issues'
    await page.goto(original)
    await page.getByRole('main').getByRole('link', {name: 'Log in', exact: true}).click()
    assert.equal(new URL(page.url()).searchParams.get('return_to'), '/feedback?filter=scroll#issues')
    await page.locator('form[action="/login.json"]').getByRole('link', {name: 'Register', exact: true}).click()
    await page.reload()
    assert.equal(new URL(page.url()).searchParams.get('return_to'), '/feedback?filter=scroll#issues')
    await page.getByRole('link', {name: 'Log in to existing account', exact: true}).click()
    await page.getByLabel('Username', {exact: true}).fill('sean')
    await page.getByLabel('Password', {exact: true}).fill('test-only-password')
    await page.getByRole('button', {name: 'Submit', exact: true}).click()
    await page.waitForURL(original)
    await page.getByRole('heading', {name: 'Help shape the site'}).waitFor()
    assert.equal(await page.getByRole('link', {name: 'Sean', exact: true}).count(), 1)
    await context.clearCookies()
    await page.goto(base + '/account')
    await page.waitForURL(/\/login\?return_to=%2Faccount$/)
    await page.goto(base + '/stats')
    await page.waitForURL(/\/login\?return_to=%2Fstats$/)
    await context.close()
    const training = await browser.newContext({viewport: {width: 1280, height: 850}, colorScheme: 'dark',
      timezoneId: 'UTC', permissions: ['clipboard-read', 'clipboard-write']})
    await training.addCookies([{name: 'signedIn', value: '1', url: base}])
    const practice = {
      staff: {hits: 8, misses: 2, activity: 0},
      ear: {hits: 3, misses: 2, activity: 4},
      'flash-cards': {hits: 0, misses: 0, activity: 0},
      'play-along': {hits: 14, misses: 2, activity: 3},
    }
    await training.route('**/hits.json', async route => {
      const request = route.request()
      const data = await new Response(request.postDataBuffer(), {headers: request.headers()}).formData()
      assert.equal(data.get('account_id'), '1')
      assert.equal(data.get('csrf_token'), 'preview-csrf')
      const entry = practice[data.get('tool')]
      for (const key of ['hits', 'misses', 'activity']) entry[key] += Number(data.get(key))
      await route.fulfill({json: {success: true}})
    })
    const statsDate = (daysAgo = 0) => {
      const date = new Date()
      date.setUTCDate(date.getUTCDate() - daysAgo)
      return date.toISOString().slice(0, 10)
    }
    await training.route('**/stats.json?*', route => {
      const tool = new URL(route.request().url()).searchParams.get('tool')
      const recent = [{date: statsDate(), ...practice[tool]}]
      if (tool === 'ear') recent.push(
        {date: statsDate(10), hits: 5, misses: 0},
        {date: statsDate(22), hits: 12, misses: 3})
      return route.fulfill({json: {
        success: true,
        stats: recent,
        overview: Object.entries(practice).map(([tool, counts]) => ({tool, ...counts})),
        summary: {best_daily_hits: practice[tool].hits, average_daily_hits: practice[tool].hits},
      }})
    })
    const trainingPage = await training.newPage()
    trainingPage.on('pageerror', error => errors.push(error.message))
    await trainingPage.goto(base + '/flash-cards/note-math')
    await trainingPage.getByRole('region', {name: 'Training', exact: true}).getByRole('link', {name: 'Play Along'}).waitFor()
    const trainingCard = trainingPage.locator('[class*="card_row"] > div').first()
    const [, trainingInterval, trainingRoot] = (await trainingCard.innerText()).match(/^([2-7]) of ([A-G][#b]?)/)
    const rootPitch = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11}[trainingRoot[0]] +
      (trainingRoot[1] === '#' ? 1 : trainingRoot[1] === 'b' ? -1 : 0)
    const trainingAnswers = trainingPage.locator('[class*="card_options"] > button')
    await trainingAnswers.nth((rootPitch + 12) % 12).click()
    const savedStats = trainingPage.waitForResponse(response => response.url().endsWith('/hits.json'))
    await trainingAnswers.nth((rootPitch + intervalSteps[trainingInterval] + 12) % 12).click()
    await trainingPage.getByRole('link', {name: 'Stats', exact: true}).click()
    await savedStats
    await trainingPage.reload()
    const trainingOverview = trainingPage.getByRole('region', {name: 'Training overview'})
    await trainingOverview.getByRole('button', {name: /Flash Cards.*1 of 2/}).waitFor()
    await trainingOverview.getByRole('button', {name: /Ear.*Interval playbacks: 4/}).click()
    await trainingPage.getByRole('heading', {name: 'Ear daily stats'}).waitFor()
    await trainingOverview.getByRole('button', {name: /Play Along.*Playback starts: 3/}).waitFor()
    const dateRange = trainingPage.getByRole('combobox', {name: 'Date range'})
    const copySummary = trainingPage.getByRole('button', {name: 'Copy summary'})
    const copiedText = () => trainingPage.evaluate(() => navigator.clipboard.readText())
    assert.equal(await dateRange.inputValue(), '15')
    for (const [days, counts] of [
      [15, '8 hits · 2 misses · 80% accuracy'],
      [7, '3 hits · 2 misses · 60% accuracy'],
      [30, '20 hits · 5 misses · 80% accuracy'],
    ]) {
      await dateRange.selectOption(String(days))
      await copySummary.press('Enter')
      await trainingPage.getByRole('status').getByText('Practice summary copied.').waitFor()
      assert.equal(await copiedText(), `Ear\nMy Napland Music Tools practice summary\n${statsDate(days - 1)} to ${statsDate()}\n${counts}`)
    }
    await trainingPage.getByRole('button', {name: 'Dismiss notification'}).click()
    await trainingPage.screenshot({path: path.join(out, 'training-stats-desktop.png')})
    await trainingPage.setViewportSize({width: 390, height: 844})
    await trainingPage.getByRole('button', {name: 'Close navigation', exact: true}).first().click()
    await trainingPage.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth)
    await trainingPage.screenshot({path: path.join(out, 'training-stats-mobile.png')})
    await trainingOverview.getByRole('button', {name: /Play Along.*Playback starts/}).click()
    await trainingPage.getByRole('heading', {name: 'Play Along daily stats'}).waitFor()
    assert.equal(await dateRange.inputValue(), '30')
    await trainingPage.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('Clipboard blocked'))
    })
    await copySummary.click()
    const manualSummary = trainingPage.getByRole('textbox', {name: 'Practice summary'})
    await manualSummary.waitFor()
    assert.match(await manualSummary.inputValue(), /^Play Along\n[\s\S]*14 hits · 2 misses · 88% accuracy$/)
    await dateRange.selectOption('7')
    assert.equal(await manualSummary.count(), 0)
    await training.close()

    const googleLogin = await browser.newContext()
    const googlePage = await googleLogin.newPage()
    await googlePage.goto(base + '/login')
    await googlePage.getByLabel('Username', {exact: true}).waitFor()
    assert.equal(await googlePage.getByRole('button', {name: 'Continue with Google', exact: true}).count(), 0)
    await googleLogin.addCookies([{name: 'googleLoginFixture', value: '1', url: base}])
    let startData
    await googlePage.route('**/auth/google/start.json', async route => {
      startData = route.request().postData()
      await route.continue()
    })
    await googlePage.route('https://accounts.google.com/o/oauth2/v2/auth?state=browser-test', route => route.fulfill({
      status: 302, headers: {Location: base + '/auth/google/callback?state=browser-test&code=mock-code'},
    }))
    await googlePage.goto(base + '/register')
    await googlePage.getByRole('button', {name: 'Continue with Google', exact: true}).waitFor()
    await googlePage.goto(base + '/login?return_to=%2Faccount')
    await googlePage.getByRole('button', {name: 'Continue with Google', exact: true}).waitFor()
    await googlePage.screenshot({path: path.join(out, 'google-login.png')})
    await googlePage.getByRole('button', {name: 'Continue with Google', exact: true}).click()
    await googlePage.waitForURL(base + '/account')
    assert.match(startData, /preview-csrf/)
    assert.match(startData, /return_to[^]*\/account/)
    await googlePage.getByText('Signed in with Google', {exact: true}).waitFor()
    await googlePage.getByRole('link', {name: 'Test musician', exact: true}).waitFor()
    assert.equal(await googlePage.getByRole('textbox', {name: 'Display name'}).inputValue(), '')
    assert.equal(await googlePage.getByText('google-browserfixture', {exact: true}).count(), 0)
    assert.equal(await googlePage.getByText('Google account linked', {exact: true}).count(), 0)
    await googlePage.screenshot({path: path.join(out, 'google-account.png')})
    await googleLogin.addCookies([{name: 'googleAccount', value: 'linked', url: base}])
    await googlePage.reload()
    await googlePage.getByText('Login username').waitFor()
    assert.equal(await googlePage.getByText('Signed in with Google', {exact: true}).count(), 0)
    assert.equal(await googlePage.getByText('Google account linked', {exact: true}).count(), 0)
    assert.equal(await googlePage.getByRole('button', {name: 'Link Google account'}).count(), 0)
    await googleLogin.close()
    assert.deepEqual(errors, [])
    console.log('Browser review passed: desktop/mobile, light/dark, signed-in/out, navigation rail, theme choices, scale search, synth search and audio release, piano heights, preference sync, and login return flow.')
  } finally {
    if (browser) await browser.close()
    await new Promise(resolve => server.close(resolve))
  }
}
main().catch(error => {console.error(error); process.exitCode = 1})
