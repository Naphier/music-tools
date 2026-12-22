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
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    const json = (value, headers = {}) => {res.writeHead(200, {'Content-Type': 'application/json', ...headers}); res.end(JSON.stringify(value))}
    if (url.pathname === '/songs.json') return json({songs: [], my_songs: []})
    if (url.pathname === '/trainer-preferences.json') { req.resume(); req.on('end', () => json({success: true})); return }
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
    res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta id="csrf_token" content="preview-csrf"><link rel="stylesheet" href="/bundle.css"></head><body><div id="page"></div><script>window.ST_initial_session=${JSON.stringify(session)};Object.defineProperty(navigator,'requestMIDIAccess',{value:undefined});</script><script src="/bundle.js"></script></body></html>`)
  })
  let browser
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const base = `http://127.0.0.1:${server.address().port}`
    browser = await chromium.launch({headless: true, ...(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {})})
    for (const [name, viewport, theme, signedIn] of [
      ['desktop-dark', {width: 1280, height: 900}, 'dark', true],
      ['desktop-light', {width: 1280, height: 900}, 'light', false],
      ['mobile-dark', {width: 390, height: 844}, 'dark', true],
      ['mobile-light', {width: 390, height: 844}, 'light', true],
    ]) {
      const context = await browser.newContext({viewport, colorScheme: theme})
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
      await scalePicker.fill('minor pent')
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
      if (signedIn) {
        await page.goto(base + '/')
        const saved = page.waitForResponse(response => response.url().endsWith('/trainer-preferences.json'))
        await page.getByRole('button', {name: 'Hide keyboard'}).click()
        assert.equal((await saved).ok(), true)
        await page.waitForFunction(() => localStorage.getItem('sightreading.trainer.pending.v1.user.1') === 'false')
        assert.equal(await page.getByText(/Saving settings|Settings saved to account/).count(), 0)
      }
      await context.close()
    }
    const studio = await browser.newContext({viewport: {width: 1280, height: 850}, colorScheme: 'light'})
    const studioPage = await studio.newPage()
    studioPage.on('pageerror', error => errors.push(error.message))
    await studioPage.goto(base + '/')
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
    await studio.close()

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
    assert.deepEqual(errors, [])
    console.log('Browser review passed: desktop/mobile, light/dark, signed-in/out, navigation rail, theme choices, scale search, piano heights, preference sync, and login return flow.')
  } finally {
    if (browser) await browser.close()
    await new Promise(resolve => server.close(resolve))
  }
}
main().catch(error => {console.error(error); process.exitCode = 1})
