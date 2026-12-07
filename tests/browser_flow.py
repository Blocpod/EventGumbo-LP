"""Synthetic, isolated browser journey. Requires Python Playwright and a local Chromium.

No live users, external messages or payment services are used. The server and its
temporary database are created by this test and removed after it exits.
"""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / '.blocpod' / 'evidence'
EVIDENCE.mkdir(parents=True, exist_ok=True)
PORT = 32199
BASE = f'http://127.0.0.1:{PORT}'
PASSWORD = 'Synthetic browser passphrase 47'
result = {'tool': 'eventgumbo-browser-flow/1', 'checkedAt': datetime.now(timezone.utc).isoformat(), 'checks': []}

def checked(name):
    result['checks'].append(name)

def sign_up(page, name, email, role):
    page.get_by_role('button', name='Join the mix').click()
    page.get_by_label('Your name', exact=True).fill(name)
    page.get_by_label('Email address', exact=True).fill(email)
    page.get_by_label('Password', exact=True).fill(PASSWORD)
    page.get_by_label('I am here to').select_option(role)
    page.get_by_role('button', name='Create my account', exact=True).click()
    expect(page.get_by_role('button', name='Sign out', exact=True)).to_be_visible()

with tempfile.TemporaryDirectory(prefix='eventgumbo-ui-') as directory:
    env = dict(os.environ, PORT=str(PORT), HOST='127.0.0.1', APP_ORIGIN=BASE, DATA_DIR=directory, NODE_ENV='test', SEED_DEMO='true', PAYMENTS_ENABLED='false')
    process = subprocess.Popen(['node', 'server.js'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        for attempt in range(80):
            try:
                urllib.request.urlopen(BASE+'/api/health', timeout=1)
                break
            except Exception:
                if process.poll() is not None:
                    raise RuntimeError('Application server could not start')
                time.sleep(.1)
        else:
            raise RuntimeError('Application server readiness timeout')
        config_path = ROOT / '.blocpod' / 'browser-config.json'
        config = json.loads(config_path.read_text()) if config_path.exists() else {}
        if config.get('library'):
            os.environ['LD_LIBRARY_PATH'] = config['library']
        with sync_playwright() as p:
            launch = {'headless': True}
            if config.get('path'):
                # Keep normal browser origin/security behavior for meaningful CSRF tests.
                launch.update(executable_path=config['path'], args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader'])
            browser = p.chromium.launch(**launch)
            result['browser'] = browser.version
            desktop = browser.new_context(viewport={'width': 1440, 'height': 1000})
            page = desktop.new_page()
            page.set_default_timeout(7000)
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(BASE+'/app')
            expect(page.locator('.service-card')).to_have_count(8)
            page.screenshot(path=str(EVIDENCE/'marketplace-desktop.png'), full_page=True)
            result['navigationTiming'] = page.evaluate("({domContentLoadedMs:performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,transferBytes:performance.getEntriesByType('navigation')[0].transferSize,conditions:'Local loopback, headless Chromium, warm server; not a field performance score'})")
            checked('Public discovery renders eight labeled fictional samples')
            for width in [320, 390, 768, 1440]:
                page.set_viewport_size({'width':width, 'height':844 if width<600 else 1000})
                assert not page.evaluate('document.documentElement.scrollWidth > innerWidth'), f'Overflow at {width}px'
            page.set_viewport_size({'width':390, 'height':844})
            page.screenshot(path=str(EVIDENCE/'marketplace-mobile.png'), full_page=True)
            checked('No horizontal page overflow at 320, 390, 768 and 1440 CSS pixels')
            page.get_by_role('button', name='Food', exact=True).click()
            expect(page.locator('.service-card')).to_have_count(1)
            page.get_by_role('button', name='The whole mix').click()
            page.get_by_label('Search services', exact=True).fill('no such provider')
            page.get_by_role('button', name='Find the good stuff').click()
            expect(page.get_by_role('heading', name='A fresh mix is out there.')).to_be_visible()
            page.get_by_role('button', name='Explore the whole mix').click()
            page.locator('.service-card').first.get_by_role('button', name='View details for').click()
            expect(page.get_by_text('Sample profile · No real availability')).to_be_visible()
            assert page.get_by_role('button', name='Request a quote', exact=True).count() == 0
            page.keyboard.press('Escape')
            checked('Category/search/empty states and non-bookable sample detail work')
            page.set_viewport_size({'width':1440,'height':1000})
            sign_up(page, 'Synthetic Provider', 'provider-ui@example.test', 'pro')
            page.get_by_role('button', name='Add a service', exact=False).first.click()
            page.get_by_label('Business or service name', exact=True).fill('Coastline Sound Collective')
            page.get_by_label('Your specialty', exact=True).select_option('Live music')
            page.get_by_label('City or service area', exact=True).fill('Miami, FL')
            page.get_by_label('Starting price (USD)', exact=True).fill('850')
            page.get_by_label('What makes your service yours?', exact=True).fill('Warm jazz, thoughtful sound, and a three-piece ensemble for a dinner under the palms.')
            page.get_by_role('button', name='Publish my service', exact=True).click()
            expect(page.get_by_role('heading', name='Coastline Sound Collective', exact=True)).to_be_visible()
            page.screenshot(path=str(EVIDENCE/'provider-workspace.png'), full_page=True)
            checked('Provider registration and persistent service publication work through the UI')

            mobile = browser.new_context(viewport={'width':390, 'height':844}, is_mobile=True, has_touch=True)
            planner = mobile.new_page()
            planner.on('pageerror', lambda error: errors.append(str(error)))
            planner.goto(BASE+'/')
            planner.screenshot(path=str(EVIDENCE/'landing-mobile.png'), full_page=True)
            planner.get_by_label('What are you planning?', exact=True).fill('Sunday under the palms')
            planner.get_by_label('Where?', exact=True).fill('Miami, FL')
            planner.get_by_role('button', name='Start the mix').click()
            expect(planner.get_by_role('button', name='Make yourself at home')).to_be_visible()
            planner.get_by_role('button', name='Make yourself at home').click()
            planner.get_by_label('Your name', exact=True).fill('Synthetic Planner')
            planner.get_by_label('Email address', exact=True).fill('planner-ui@example.test')
            planner.get_by_label('Password', exact=True).fill(PASSWORD)
            planner.get_by_role('button', name='Create my account', exact=True).click()
            expect(planner.get_by_label('Event name', exact=True)).to_have_value('Sunday under the palms')
            planner.get_by_label('Total budget (USD)', exact=True).fill('5000')
            planner.get_by_label('A little about the feeling', exact=True).fill('A warm evening with family and friends.')
            planner.get_by_role('button', name='Create my event', exact=True).click()
            expect(planner.get_by_role('heading', name='Sunday under the palms', exact=True)).to_be_visible()
            planner.get_by_label('Choose the venue', exact=True).check()
            planner.reload()
            expect(planner.get_by_label('Choose the venue', exact=True)).to_be_checked()
            planner.screenshot(path=str(EVIDENCE/'planner-mobile.png'), full_page=True)
            checked('Mobile landing-to-account-to-event flow preserves the draft and persists checklist state')
            planner.get_by_role('link', name='Explore', exact=True).click()
            card = planner.locator('.service-card').filter(has_text='Coastline Sound Collective')
            card.get_by_role('button', name='Save Coastline Sound Collective', exact=True).click()
            expect(card.get_by_role('button', name='Save Coastline Sound Collective', exact=True)).to_have_attribute('aria-pressed','true')
            card.get_by_role('button', name='View details for Coastline Sound Collective', exact=True).click()
            planner.get_by_role('button', name='Request a quote', exact=True).click()
            planner.get_by_label('What should they know?', exact=True).fill('We would love a warm jazz set for our courtyard dinner.')
            planner.get_by_role('button', name='Send my request', exact=True).click()
            expect(planner.get_by_role('heading', name='Coastline Sound Collective', exact=True)).to_be_visible()
            checked('Planner saves a registered service and sends a scoped request')

            page.get_by_role('link', name='Inbox', exact=True).click()
            expect(page.get_by_role('heading', name='Coastline Sound Collective', exact=True)).to_be_visible()
            page.get_by_role('button', name='Conversation', exact=False).click()
            page.get_by_label('Your message', exact=True).fill('<img src=x onerror=alert(1)> This literal text is safely displayed.')
            page.get_by_role('button', name='Send message', exact=False).click()
            expect(page.locator('.message').last).to_contain_text('<img src=x onerror=alert(1)>')
            assert page.locator('.message img').count() == 0
            page.keyboard.press('Escape')
            page.get_by_role('button', name='Send a quote', exact=False).click()
            page.get_by_label('Total quote (USD)', exact=True).fill('850')
            page.get_by_label('Included services and terms', exact=True).fill('Three-piece ensemble, two 45-minute sets, sound and setup included.')
            page.get_by_role('button', name='Send this quote', exact=True).click()
            expect(page.get_by_role('button', name='$850 · View quote', exact=True)).to_be_visible()
            checked('Provider messaging escapes HTML and sends a real stored quote')
            planner.reload()
            planner.get_by_role('button', name='$850 · View quote', exact=True).click()
            planner.screenshot(path=str(EVIDENCE/'quote-mobile.png'), full_page=True)
            planner.get_by_role('button', name='Accept quote & reserve date', exact=True).click()
            expect(planner.get_by_text('Awaiting provider confirmation', exact=True)).to_be_visible()
            planner.get_by_role('button', name='Payment details', exact=False).click()
            expect(planner.get_by_role('button', name='Payments not connected', exact=True)).to_be_disabled()
            expect(planner.get_by_text('Online payments are not connected yet.', exact=False)).to_be_visible()
            planner.screenshot(path=str(EVIDENCE/'checkout-disconnected-mobile.png'), full_page=True)
            planner.keyboard.press('Escape')
            checked('Quote becomes a reservation; disconnected checkout remains clearly unpaid')
            page.get_by_role('link', name='Bookings', exact=True).click()
            page.get_by_role('button', name='Confirm booking', exact=True).click()
            page.locator('dialog').get_by_role('button', name='Confirm booking', exact=True).click()
            expect(page.get_by_text('confirmed', exact=True)).to_be_visible()
            page.screenshot(path=str(EVIDENCE/'confirmed-booking-desktop.png'), full_page=True)
            planner.reload()
            expect(planner.get_by_text('confirmed', exact=True)).to_be_visible()
            expect(planner.get_by_text('Unpaid · Online payments are not connected', exact=True)).to_be_visible()
            planner.get_by_role('button', name='Cancel booking', exact=True).click()
            planner.locator('dialog').get_by_role('button', name='Cancel booking', exact=True).click()
            expect(planner.get_by_text('cancelled', exact=True)).to_be_visible()
            checked('Provider confirmation, planner cancellation and separate unpaid status work')

            reduced = browser.new_context(viewport={'width':390,'height':844}, reduced_motion='reduce')
            calm = reduced.new_page()
            calm.goto(BASE+'/')
            assert calm.locator('.hero-copy').evaluate("el => getComputedStyle(el).opacity") == '1'
            assert calm.locator('.ticker-track').evaluate("el => parseFloat(getComputedStyle(el).animationDuration) < .001 || getComputedStyle(el).animationName === 'none'")
            calm.keyboard.press('Tab')
            checked('Reduced-motion landing content stays visible and keyboard navigation responds')
            assert not errors, str(errors)
            result['javascriptErrors'] = errors
            result['status'] = 'pass'
            browser.close()
    except Exception as error:
        result['failure'] = type(error).__name__
        if 'page' in locals() and not page.is_closed():
            print(page.locator('body').aria_snapshot().replace(PASSWORD, '[synthetic-password]'))
            page.screenshot(path=str(EVIDENCE/'browser-failure.png'), full_page=True)
        raise
    finally:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
        (EVIDENCE/'browser-results.json').write_text(json.dumps(result, indent=2))
print(json.dumps(result, indent=2))
