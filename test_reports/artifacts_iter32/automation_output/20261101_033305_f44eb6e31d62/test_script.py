async def run_test(page, output_dir, page_url):
    await page.set_viewport_size({'width':375,'height':667})
    base = page.url.split('/login')[0]
    for username, password, dashboard in [('Pelanggan','pelanggan123','coin-balance'),('Pegawai','pegawai123','btn-terima-order'),('owner','owner123','fab-buat-order')]:
        try:
            await page.get_by_test_id('login-username').wait_for(state='visible',timeout=30000)
            await page.get_by_test_id('login-username').fill(username)
            await page.get_by_test_id('login-password').fill(password)
            await page.get_by_test_id('login-submit').click(force=True)
            await page.get_by_test_id(dashboard).wait_for(state='visible',timeout=30000)
            print('PASS role login',username,page.url)
            await page.reload()
            await page.get_by_test_id(dashboard).wait_for(state='visible',timeout=30000)
            print('PASS session hydration survives reload',username)
            if username == 'owner':
                await page.get_by_test_id('fab-buat-order').click(force=True)
                await page.wait_for_url('**/order-baru',timeout=15000)
                await page.get_by_test_id('order-customer-search').wait_for(state='visible',timeout=15000)
                print('PASS Owner Buat Order opens form')
                await page.screenshot(path='/app/test_reports/artifacts_iter32/automation_output/20261101_033305_f44eb6e31d62/owner_order.jpeg', type="jpeg", quality=40, full_page=False)
                await page.goto(base+'/setelan')
            await page.get_by_test_id('logout-btn').scroll_into_view_if_needed()
            await page.get_by_test_id('logout-btn').click(force=True)
            await page.get_by_test_id('login-username').wait_for(state='visible',timeout=15000)
            saved = await page.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.includes('jw_session')||k.includes('jw_app_version')))")
            assert not saved, str(saved)
            print('PASS logout storage cleanup',username)
            await page.go_back()
            await page.get_by_test_id('login-username').wait_for(state='visible',timeout=15000)
            assert '/login' in page.url
            print('PASS logout back blocked',username)
            await page.goto(base+'/order-baru')
            await page.get_by_test_id('login-username').wait_for(state='visible',timeout=15000)
            assert '/login' in page.url
            print('PASS logout direct protected navigation blocked',username)
        except Exception as e:
            print('FAIL role flow',username,str(e))
            print('URL:',page.url)
            print((await page.locator('body').inner_text())[:1800])
            print('TEST IDS',await page.locator('[data-testid]').evaluate_all('(els)=>els.map(el=>el.dataset.testid)'))
            await page.screenshot(path='/app/test_reports/artifacts_iter32/automation_output/20261101_033305_f44eb6e31d62/artifacts_iter32.jpeg'+username+'_failure.jpeg', type="jpeg", quality=40, full_page=False)
            break
    error_text = await page.evaluate("""() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }""")
    print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
