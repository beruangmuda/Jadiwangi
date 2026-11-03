async def run_test(page, output_dir, page_url):
    import uuid
    from datetime import datetime, timedelta, timezone
    try:
        await page.set_viewport_size({"width":1920,"height":1080})
        await page.get_by_test_id('portal-login-email-input').fill('praditop@gmail.com')
        await page.get_by_test_id('portal-login-password-input').fill('Jadiwangi2026!')
        await page.get_by_test_id('portal-login-submit-button').click(force=True)
        await page.wait_for_url('**/dashboard', timeout=15000)
        await page.wait_for_function("!document.querySelector('[data-testid=refresh-growth-button]').disabled")
        print('PASS: portal load and manager login')
        for period in ['daily','weekly','monthly','yearly','ytd']:
            assert await page.get_by_test_id(f'growth-{period}-card').is_visible()
        print('PASS: all five growth cards visible')
        await page.get_by_test_id('growth-panel').scroll_into_view_if_needed()
        await page.screenshot(path='/app/test_reports/artifacts/iteration7_growth/automation_output/20261103_154456_e5c410bc4519/iteration7_growth_desktop.jpeg', type="jpeg", quality=40, full_page=False)
        await page.get_by_test_id('generate-webhook-key-button').click(force=True)
        await page.get_by_test_id('webhook-key-value').wait_for()
        await page.add_style_tag(content='[data-testid="webhook-key-value"] { visibility:hidden !important; }')
        secret = await page.get_by_test_id('webhook-key-value').text_content()
        base = page.url.split('/dashboard')[0]
        await page.context.grant_permissions(['clipboard-read','clipboard-write'])
        for testid, label in [('copy-webhook-endpoint-button','Salin endpoint webhook'),('copy-webhook-key-button','Salin API key')]:
            button = page.get_by_test_id(testid)
            assert await button.get_attribute('aria-label') == label
            assert await button.get_attribute('title')
            await button.click(force=True)
            copied = await page.evaluate('navigator.clipboard.readText()')
            expected = secret if 'key' in testid else base + '/api/integrations/jadiwangi-app/transactions'
            assert copied == expected
        print('PASS: both copy controls have accessible labels and copy correct values (secrets not logged)')
        token = await page.evaluate("localStorage.getItem('jadiwangi_token')")
        auth = {'Authorization': 'Bearer ' + token}
        async def growth():
            response = await page.request.get(base + '/api/growth', headers=auth)
            assert response.status == 200
            return (await response.json())['daily']['current']
        async def send(kind):
            suffix = uuid.uuid4().hex
            event = 'TEST_ui_growth_' + kind + '_' + suffix
            print('CLEANUP_EVENT: ' + event)
            response = await page.request.post(base + '/api/integrations/jadiwangi-app/transactions', headers={'X-Jadiwangi-Key':secret}, data={'event_id':event,'transaction_id':'TEST_ui_tx_' + suffix,'customer_name':'TEST_UI_Customer','phone':'081' + str(int(suffix[:9],16)), 'transaction_at':(datetime.now(timezone.utc)-timedelta(seconds=2)).isoformat(),'total':54321,'service':'TEST_UI_Service','outlet':'TEST_UI_Outlet'})
            assert response.status == 202
            assert (await response.json())['status'] == 'accepted'
        async def matches(metrics):
            await page.wait_for_function("([count,revenue,newCount]) => {const card=document.querySelector('[data-testid=growth-daily-card]'); return card.querySelector('small').textContent.includes(count+' transaksi') && card.querySelector('b').textContent === 'Rp'+Number(revenue).toLocaleString('id-ID') && card.querySelector('strong').textContent === newCount+' pelanggan baru';}", arg=[metrics['transaction_count'],metrics['revenue'],metrics['new_customers']], timeout=40000)
        before = await growth()
        await send('manual')
        after = await growth()
        assert after['transaction_count'] == before['transaction_count'] + 1
        assert after['revenue'] == before['revenue'] + 54321
        async with page.expect_response(lambda response: response.url == base + '/api/growth' and response.request.method == 'GET'):
            await page.get_by_test_id('refresh-growth-button').click(force=True)
        await matches(after)
        print('PASS: real incoming transaction reflected by manual refresh, including count/revenue/new customer')
        await send('polling')
        polled = await growth()
        assert polled['transaction_count'] == after['transaction_count'] + 1
        assert polled['revenue'] == after['revenue'] + 54321
        await matches(polled)
        print('PASS: automatic polling displays second transaction without clicking or reloading within 40 seconds')
        await page.reload()
        await page.wait_for_function("!document.querySelector('[data-testid=refresh-growth-button]').disabled")
        assert await page.get_by_test_id('webhook-setup-card').count() == 0
        print('PASS: API key disappears after reload')
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('growth-panel').scroll_into_view_if_needed()
        for period in ['daily','weekly','monthly','yearly','ytd']:
            assert await page.get_by_test_id(f'growth-{period}-card').is_visible()
        assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        await page.screenshot(path='/app/test_reports/artifacts/iteration7_growth/automation_output/20261103_154456_e5c410bc4519/iteration7_growth_mobile.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS: mobile five-card layout has no horizontal page overflow')
        error_text = await page.evaluate("""() => {
        const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
        return errorElements.map(el => el.textContent).join(", ");
        }""")
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print(f'FAIL: focused growth UI run: {e}')
