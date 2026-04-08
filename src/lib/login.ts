interface SSORep {
    uid: number;
    token: string;
}

type SSOUnauthRep = {
    type: "InvalidCode"
} | {
    type: "ServiceNotAuthorized",
    token: string,
    service_id: number
}

function jump_to_sso() {
    const url = new URL('https://sso.subit.org.cn/oauth');
    const cururl_obj = new URL(window.location.href);
    const cururl = cururl_obj.origin + cururl_obj.pathname;
    url.searchParams.set('from', cururl);
    window.location.href = url.href;
}

function jump_to_sso_auth(serviceid: number) {
    const url = new URL('https://sso.subit.org.cn/authorize/'+serviceid);
    const cururl_obj = new URL(window.location.href);
    const cururl = cururl_obj.origin + cururl_obj.pathname;
    url.searchParams.set('from', cururl);
    window.location.href = url.href;
}

async function login_by_sso(code: string): Promise<number> {
    try {
        const xhr = await fetch("/api/auth/ssologin", {
            method: "POST",
            headers: {
                "content-type": "application/json"
            },
            body: JSON.stringify({
                code
            })
        });
        if(xhr.status != 200) {
            if(xhr.status == 401) {
                const t = await xhr.json() as SSOUnauthRep;
                if(t.type == "ServiceNotAuthorized") {
                    localStorage.setItem("sso_tmp_refresh_token", t.token);
                    return t.service_id;
                }
                return -1;
            }
            throw new Error(await xhr.text());
        }
        const t = await xhr.json() as SSORep;
        localStorage.setItem("token", t.token);
        localStorage.setItem("uid", t.uid.toString());
        return 0;
    } catch(e) {
        console.log(e);
        return -1;
    }
}

async function complete_sso(refresh_token: string): Promise<number> {//调用
    if(refresh_token == null) {
        return -1;
    }
    try {
        const xhr = await fetch("/api/auth/completesso", {
            method: "POST",
            headers: {
                "content-type": "application/json"
            },
            body: JSON.stringify({
                refresh_token
            })
        });
        if(xhr.status != 200) {
            throw new Error(await xhr.text());
        }
        const t = await xhr.json() as SSORep;
        localStorage.setItem("token", t.token);//*
        localStorage.setItem("uid", t.uid.toString());
        return 0;
    } catch(e) {
        console.log(e);
        return -1;
    }
}


export default async function sso_login() {//*
    const code = new URLSearchParams(window.location.search).get("code");
    if(code) {
        login_by_sso(code).then((r) => {
            if(r == 0) {
                window.location.href = "/";
            }
            if(r > 0) {
                jump_to_sso_auth(r);
            }
        });
    }
    else {
        const status = new URLSearchParams(window.location.search).get("authorizeStatus");
        if(status && status == "success") {
            const refresh_token = localStorage.getItem("sso_tmp_refresh_token");
            localStorage.removeItem("sso_tmp_refresh_token");
            if(refresh_token) {
                const r = await complete_sso(refresh_token)
                if(r == 0) {
                    window.location.href = "/";
                    return;
                }
            }
        }
        localStorage.removeItem("sso_tmp_refresh_token");
        jump_to_sso();
    }
}
