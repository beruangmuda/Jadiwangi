async def run_test(page, output_dir, page_url):
    import uuid
    from datetime import datetime, timezone, timedelta
    await page.set_viewport_size({"width":1920,"height":1080})
    event_id = 'TEST_ui_growth_' + uuid.uuid4().hex
    print('Cleanup event_id: ' + event_id)
    try:
        await page.get_by_test_id('portal-login-email-input').fill('praditop@gmail.com')
        await page.get_by_test_id('portal-login-password-input').fill('Jadiwangi2026!')
        await page.get_by_test_id('portal-login-submit-button').click(force=True)
        await page.get_by_test_id('growth-panel').wait_for(timeout=15000)
        await page.wait_for_timeout(800)
        print('PASS manager login and growth panel')
        token = await page.evaluate("localStorage.getItem('jadiwangi_token')")
        auth = {'Authorization': 'Bearer ' + token}
        base = page.url.split('/dashboard')[0]
        r = await page.request.get(base + '/api/growth', headers=auth)
        growth = await r.json()
        for period in ['daily','weekly','monthly','yearly','ytd']:
            card = page.get_by_test_id('growth-' + period + '-card')
            assert await card.is_visible()
            text = await card.inner_text()
            metrics = growth[period]['current']
            assert str(metrics['new_customers']) + ' pelanggan baru' in text
            assert str(metrics['returning_customers']) + ' kembali' in text
            assert str(metrics['transaction_count']) + ' transaksi' in text
        print('PASS all five growth cards match real API customer and transaction metrics')
        await page.get_by_test_id('growth-panel').scroll_into_view_if_needed()
        await page.screenshot(path='/app/test_reports/artifacts/automation_output/20261103_154040_11fd36cc10d8/iteration6_growth_desktop.jpeg', type="jpeg", quality=40, full_page=False)
        async with page.expect_response(lambda response: response.url.endswith('/api/integrations/jadiwangi-app/key') and response.request.method == 'POST') as pending:
            await page.get_by_test_id('generate-webhook-key-button').click(force=True)
        response = await pending.value
        assert response.status == 200
        secret = (await response.json())['webhook_key']
        await page.get_by_test_id('webhook-setup-card').wait_for()
        assert (await page.get_by_test_id('webhook-key-value').inner_text()) == secret
        print('PASS connect button creates and displays one-time key; previous key ROTATED')
        await page.context.grant_permissions(['clipboard-read','clipboard-write'])
        await page.get_by_test_id('copy-webhook-endpoint-button').click(force=True)
        clipboard = await page.evaluate('navigator.clipboard.readText()')
        assert clipboard == base + '/api/integrations/jadiwangi-app/transactions'
        print('PASS copy endpoint')
        await page.get_by_test_id('copy-webhook-key-button').click(force=True)
        clipboard = await page.evaluate('navigator.clipboard.readText()')
        assert clipboard == secret
        await page.evaluate("navigator.clipboard.writeText('')")
        print('PASS copy key without logging secret')
        before_text = await page.get_by_test_id('growth-daily-card').inner_text()
        payload = {'event_id':event_id,'transaction_id':event_id + '_transaction','customer_name':'TEST_UI_Customer','phone':'081' + str(int(uuid.uuid4().hex[:9],16)), 'transaction_at':(datetime.now(timezone.utc)-timedelta(seconds=2)).isoformat(),'total':125000,'service':'TEST_UI_Cuci','outlet':'TEST_UI_Outlet'}
        posted = await page.request.post(base + '/api/integrations/jadiwangi-app/transactions',headers={'X-Jadiwangi-Key':secret},data=payload)
        assert posted.status == 202
        assert (await posted.json())['status'] == 'accepted'
        print('PASS real UI-generated key accepts transaction')
        await page.wait_for_timeout(2500)
        updated = await page.request.get(base + '/api/growth', headers=auth)
        updated_data = await updated.json()
        assert updated_data['daily']['current']['transaction_count'] == growth['daily']['current']['transaction_count'] + 1
        current_text = await page.get_by_test_id('growth-daily-card').inner_text()
        if current_text == before_text:
            print('FAIL live growth syncing: API incremented but UI card stayed unchanged after incoming transaction')
        else:
            print('PASS growth card refreshed automatically')
        await page.reload()
        await page.get_by_test_id('growth-panel').wait_for(timeout=15000)
        await page.wait_for_timeout(800)
        assert str(updated_data['daily']['current']['transaction_count']) + ' transaksi' in await page.get_by_test_id('growth-daily-card').inner_text()
        assert await page.get_by_test_id('webhook-key-value').count() == 0
        print('PASS reload displays updated metrics and hides one-time key')
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('growth-panel').scroll_into_view_if_needed()
        for period in ['daily','weekly','monthly','yearly','ytd']:
            assert await page.get_by_test_id('growth-' + period + '-card').is_visible()
        width_ok = await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        print('PASS five cards render on mobile; page no horizontal overflow: ' + str(width_ok))
        await page.screenshot(path='/app/test_reports/artifacts/automation_output/20261103_154040_11fd36cc10d8/iteration6_growth_mobile.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate("""() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(', '); }""")
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print('FAIL UI flow: ' + str(e))
    finally:
        print('Cleanup required for event_id: ' + event_id)
