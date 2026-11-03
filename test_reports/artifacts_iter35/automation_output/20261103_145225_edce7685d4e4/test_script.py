async def run_test(page, output_dir, page_url):
    await page.set_viewport_size({"width": 375, "height": 667})
    dialogs = []
    requests_seen = []
    page.on('dialog', lambda dialog: dialogs.append(dialog.message))
    page.on('request', lambda request: requests_seen.append((request.method, request.url)))
    try:
        await page.get_by_test_id('login-username').wait_for(timeout=30000)
        print('PASS: public login preview loaded')
        await page.get_by_test_id('login-username').fill('pegawai')
        await page.get_by_test_id('login-password').fill('pegawai123')
        await page.get_by_test_id('login-submit').click(force=True)
        await page.get_by_test_id('post-daily-closing').wait_for(timeout=30000)
        print('PASS: employee dashboard and closing button loaded')
        status = await page.get_by_test_id('closing-status').inner_text()
        assert status == 'Atur outlet terlebih dahulu', status
        print('PASS: explicit outlet setup status')
        bounds = await page.get_by_test_id('post-daily-closing').bounding_box()
        assert bounds['height'] >= 44 and bounds['width'] >= 44
        print(f'PASS: closing touch target {bounds}')
        await page.get_by_test_id('post-daily-closing').click(force=True)
        await page.wait_for_timeout(500)
        print(f'Captured browser dialogs: {dialogs}')
        alert_visible = await page.get_by_text('Outlet belum diatur', exact=True).is_visible()
        print(f'Outlet alert in DOM: {alert_visible}')
        assert alert_visible or any('Outlet belum diatur' in message or 'Minta Owner' in message for message in dialogs), 'No outlet setup alert shown after tap'
        print('PASS: outlet setup alert shown')
    except Exception as exc:
        print(f'FAIL: {exc}')
    finally:
        posts = [url for method, url in requests_seen if method == 'POST' and '/api/closings/daily' in url]
        print(f'Closing POST calls during no-outlet UI flow: {len(posts)}')
        print(f'External Backroom/WhatsApp calls: {[url for _, url in requests_seen if "backroom.jadiwangilaundry.com" in url or "graph.facebook.com" in url or "wa.me" in url]}')
        error_text = await page.evaluate("""() => {
        const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
        return errorElements.map(el => el.textContent).join(", ");
        }""")
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
        await page.screenshot(path='/app/test_reports/artifacts_iter35/automation_output/20261103_145225_edce7685d4e4/closing_no_outlet.jpeg', type="jpeg", quality=40, full_page=False)
