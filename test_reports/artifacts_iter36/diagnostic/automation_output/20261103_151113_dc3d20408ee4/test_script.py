async def run_test(page, output_dir, page_url):
    await page.set_viewport_size({"width":375,"height":667})
    seen=[]
    page.on('request',lambda r:seen.append((r.method,r.url,bool(r.headers.get('authorization')))))
    try:
        await page.get_by_test_id('login-username').wait_for(timeout=30000)
        await page.get_by_test_id('login-username').fill('pegawai')
        await page.get_by_test_id('login-password').fill('pegawai123')
        await page.get_by_test_id('login-submit').click(force=True)
        await page.get_by_test_id('post-daily-closing').wait_for(timeout=30000)
        await page.wait_for_timeout(500)
        saved=await page.evaluate("JSON.parse(localStorage.getItem('jw_session_v1'))")
        token=saved['session_token']
        await page.get_by_test_id('logout-btn').click(force=True)
        await page.get_by_test_id('login-submit').wait_for(timeout=10000)
        await page.wait_for_timeout(500)
        state=await page.evaluate("({sessionPresent:localStorage.getItem('jw_session_v1')!==null,version:localStorage.getItem('jw_app_version')})")
        print(f'Logout storage diagnostic: {state}')
        status=await page.evaluate("""async t => (await fetch('/api/closings/today',{headers:{Authorization:'Bearer '+t}})).status""",token)
        print(f'Logout revocation status: {status}')
        assert not state['sessionPresent'] and status==401
        print('PASS logout session cleared and backend token revoked')
        saved.pop('session_token')
        await page.evaluate("""s => {localStorage.setItem('jw_session_v1',JSON.stringify(s));localStorage.setItem('jw_app_version',JSON.stringify('1.0.0'));}""",saved)
        start=len(seen)
        await page.reload()
        await page.get_by_test_id('login-submit').wait_for(timeout=30000)
        assert await page.evaluate("localStorage.getItem('jw_session_v1')===null")
        assert not await page.get_by_test_id('post-daily-closing').count()
        assert not [u for m,u,a in seen[start:] if '/closings/' in u]
        print('PASS legacy no-token session removed and Closing inaccessible')
        await page.get_by_test_id('login-username').fill('pegawai')
        await page.get_by_test_id('login-password').fill('pegawai123')
        start=len(seen)
        await page.get_by_test_id('login-submit').click(force=True)
        await page.get_by_test_id('post-daily-closing').wait_for(timeout=30000)
        assert any('/auth/login' in u and not a for m,u,a in seen[start:])
        print('PASS re-login has no stale API Authorization header')
    except Exception as e:
        print(f'FAIL diagnostic: {repr(e)}')
    finally:
        if await page.get_by_test_id('logout-btn').count():
            await page.get_by_test_id('logout-btn').click(force=True)
            await page.get_by_test_id('login-submit').wait_for(timeout=10000)
