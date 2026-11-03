async def run_test(page, output_dir, page_url):
    import json
    await page.set_viewport_size({"width":375,"height":667})
    requests_seen=[]
    page.on('request',lambda r:requests_seen.append((r.method,r.url,bool(r.headers.get('authorization')))))
    saved=None
    token=None
    try:
        await page.get_by_test_id('login-username').wait_for(timeout=30000)
        await page.get_by_test_id('login-username').fill('pegawai')
        await page.get_by_test_id('login-password').fill('pegawai123')
        await page.get_by_test_id('login-submit').click(force=True)
        await page.get_by_test_id('post-daily-closing').wait_for(timeout=45000)
        await page.wait_for_timeout(700)
        saved=await page.evaluate("JSON.parse(localStorage.getItem('jw_session_v1'))")
        token=saved['session_token']
        print('PASS employee login stores opaque session token')
        assert await page.get_by_test_id('closing-status').inner_text()=='Atur outlet terlebih dahulu'
        bounds=await page.get_by_test_id('post-daily-closing').bounding_box()
        assert bounds['height']>=44
        await page.get_by_test_id('post-daily-closing').click(force=True)
        await page.get_by_test_id('closing-dialog').wait_for(timeout=5000)
        assert await page.get_by_test_id('closing-dialog-title').inner_text()=='Outlet belum diatur'
        assert 'Minta Owner membuat outlet' in await page.get_by_test_id('closing-dialog-message').inner_text()
        assert await page.get_by_test_id('closing-dialog-dismiss').inner_text()=='Mengerti'
        box=await page.get_by_test_id('closing-dialog-dismiss').bounding_box()
        assert box['height']>=44
        top=await page.evaluate("""() => { const e=document.querySelector('[data-testid="closing-dialog-dismiss"]');const b=e.getBoundingClientRect();return e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)); }""")
        assert top, 'Dialog action covered by dashboard layer'
        print('PASS portal dialog title/instruction/touch target; hit-test above dashboard')
        await page.screenshot(path='/app/test_reports/artifacts_iter36/automation_output/automation_output/20261103_151052_0a34e7d11f41/closing_portal.jpeg', type="jpeg", quality=40, full_page=False)
        await page.get_by_test_id('closing-dialog-dismiss').click()
        await page.get_by_test_id('closing-dialog').wait_for(state='detached')
        print('PASS actual unforced Mengerti tap dismisses portal')
        assert not [u for m,u,a in requests_seen if m=='POST' and '/closings/' in u]
        assert any('/closings/today' in u and a for m,u,a in requests_seen)
        print('PASS Closing GET sends bearer; no-outlet tap makes no POST')
        await page.get_by_test_id('logout-btn').click(force=True)
        await page.get_by_test_id('login-submit').wait_for(timeout=10000)
        assert await page.evaluate("localStorage.getItem('jw_session_v1')===null && localStorage.getItem('jw_app_version')===null")
        result=await page.evaluate("""async token => {const r=await fetch('/api/closings/today',{headers:{Authorization:'Bearer '+token}});return r.status;}""",token)
        assert result==401
        print('PASS logout deletes persisted session/version and revokes old token')
        legacy=dict(saved)
        legacy.pop('session_token')
        await page.evaluate("""legacy => {localStorage.setItem('jw_session_v1',JSON.stringify(legacy));localStorage.setItem('jw_app_version',JSON.stringify('1.0.0'));}""",legacy)
        start=len(requests_seen)
        await page.reload()
        await page.get_by_test_id('login-submit').wait_for(timeout=30000)
        assert await page.evaluate("localStorage.getItem('jw_session_v1')===null")
        assert not await page.get_by_test_id('post-daily-closing').count()
        assert not [u for m,u,a in requests_seen[start:] if '/closings/' in u]
        print('PASS fresh legacy session without token is removed; Closing inaccessible')
        await page.get_by_test_id('login-username').fill('pegawai')
        await page.get_by_test_id('login-password').fill('pegawai123')
        start=len(requests_seen)
        await page.get_by_test_id('login-submit').click(force=True)
        await page.get_by_test_id('post-daily-closing').wait_for(timeout=30000)
        assert any('/auth/login' in u and not a for m,u,a in requests_seen[start:])
        print('PASS re-login sends no stale API bearer token')
    except Exception as e:
        print(f'FAIL UI regression: {e}')
    finally:
        if await page.get_by_test_id('logout-btn').count():
            await page.get_by_test_id('logout-btn').click(force=True)
            await page.get_by_test_id('login-submit').wait_for(timeout=10000)
        external=[u for m,u,a in requests_seen if 'backroom.' in u or 'graph.facebook.com' in u or 'wa.me' in u]
        print(f'External Backroom/WhatsApp requests: {len(external)}')
        error_text=await page.evaluate("""() => {
        const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
        return errorElements.map(el => el.textContent).join(", ");
        }""")
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
