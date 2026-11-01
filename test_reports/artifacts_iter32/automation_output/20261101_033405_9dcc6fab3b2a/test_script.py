async def run_test(page, output_dir, page_url):
    await page.set_viewport_size({'width':375,'height':667})
    base=page.url.split('/login')[0]
    try:
        for route in ['/manage/pegawai','/proses/TEST_missing','/timbang/TEST_missing','/order-detail/TEST_missing','/bayar','/setelan']:
            await page.goto(base+route)
            await page.get_by_test_id('login-username').wait_for(state='visible',timeout=15000)
            assert '/login' in page.url
            print('PASS fresh protected route',route)
        for username,password,button,home,route in [('Pegawai','pegawai123','employee-topup','btn-terima-order','/manage/topup'),('owner','owner123','today-customers','fab-buat-order','/hari-ini')]:
            await page.get_by_test_id('login-username').fill(username)
            await page.get_by_test_id('login-password').fill(password)
            await page.get_by_test_id('login-submit').click(force=True)
            await page.get_by_test_id(home).wait_for(state='visible',timeout=30000)
            await page.get_by_test_id(button).wait_for(state='visible',timeout=30000)
            await page.get_by_test_id(button).click(force=True)
            await page.wait_for_timeout(1500)
            if route in page.url:
                print('PASS dashboard link',username,button,page.url)
            else:
                print('FAIL dashboard link blocked by role guard',username,button,'expected',route,'actual',page.url)
            await page.screenshot(path='/app/test_reports/artifacts_iter32/automation_output/20261101_033405_9dcc6fab3b2a/artifacts_iter32.jpeg'+button+'_result.jpeg', type="jpeg", quality=40, full_page=False)
            if username=='owner': await page.goto(base+'/setelan')
            await page.get_by_test_id('logout-btn').scroll_into_view_if_needed()
            await page.get_by_test_id('logout-btn').click(force=True)
            await page.get_by_test_id('login-username').wait_for(state='visible',timeout=15000)
    except Exception as e:
        print('FAIL additional guards/links:',str(e),page.url)
    error_text = await page.evaluate("""() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }""")
    print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
