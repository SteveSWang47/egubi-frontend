<script lang="ts">
	import { onMount } from 'svelte';
	import { Html5Qrcode } from 'html5-qrcode';
	import QRCode from 'qrcode';
	import favicon from '$lib/assets/favicon.jpg';
	import sso_login from '$lib/login';
	import {
		ApiError,
		createPayment,
		getStatus,
		getUserInfo,
		issueCash,
		receivePayment,
		type PayConfirmRep,
		type UserInfoRep
	} from '$lib/api';

	const POLL_INTERVAL_MS = 3000;
	const SCANNER_ELEMENT_ID = 'egubi-qr-reader';

	let isBooting = $state(true);
	let bootError = $state('');

	let userInfo = $state<UserInfoRep | null>(null);
	let balance = $state(0);
	let isAdmin = $state(false);
	let statusError = $state('');
	let pollTimer: number | null = null;

	let bannerText = $state('');
	let bannerTone = $state<'normal' | 'success' | 'error'>('normal');

	let payAmountInput = $state('');
	let payBusy = $state(false);
	let payError = $state('');
	let payToken = $state('');
	let payQrDataUrl = $state('');

	let receiveTokenInput = $state('');
	let receiveBusy = $state(false);
	let receiveError = $state('');
	let receiveResult = $state<PayConfirmRep | null>(null);

	let issueAmountInput = $state('');
	let issueBusy = $state(false);
	let issueError = $state('');

	let scanner = $state<Html5Qrcode | null>(null);
	let scanActive = $state(false);
	let scanError = $state('');

	const avatarUrl = $derived(userInfo?.avatar?.trim() ? userInfo.avatar : favicon);

	function setBanner(tone: 'normal' | 'success' | 'error', text: string) {
		bannerTone = tone;
		bannerText = text;
	}

	function logout() {
		stopPolling();
		void stopScanner();
		localStorage.removeItem('token');
		localStorage.removeItem('uid');
		localStorage.removeItem('sso_tmp_refresh_token');
		window.location.href = '/';
	}

	function parseAmount(input: string): number | null {
		const cleaned = input.trim();
		if (!/^[1-9]\d*$/.test(cleaned)) {
			return null;
		}
		const amount = Number(cleaned);
		if (!Number.isSafeInteger(amount) || amount < 1) {
			return null;
		}
		return amount;
	}

	async function resolveErrorMessage(error: unknown, fallback: string): Promise<string> {
		if (error instanceof ApiError) {
			if (error.status === 401) {
				await sso_login();
				return '登录状态已失效，正在重新登录。';
			}
			return error.message || fallback;
		}
		return fallback;
	}

	function startPolling() {
		if (pollTimer !== null) {
			window.clearInterval(pollTimer);
		}
		pollTimer = window.setInterval(() => {
			void refreshStatus();
		}, POLL_INTERVAL_MS);
	}

	function stopPolling() {
		if (pollTimer !== null) {
			window.clearInterval(pollTimer);
			pollTimer = null;
		}
	}

	async function ensureAuthenticated(): Promise<boolean> {
		const params = new URLSearchParams(window.location.search);
		const hasSsoCallback = params.has('code') || params.get('authorizeStatus') === 'success';
		const token = localStorage.getItem('token');
		if (hasSsoCallback || !token) {
			await sso_login();
			return false;
		}
		return true;
	}

	async function refreshStatus() {
		try {
			const state = await getStatus();
			balance = state.cash;
			isAdmin = state.is_admin;
			statusError = '';
		} catch (error) {
			statusError = await resolveErrorMessage(error, '余额轮询失败，请稍后重试。');
		}
	}

	async function loadUserInfo() {
		const info = await getUserInfo();
		userInfo = info;
		balance = info.cash;
		isAdmin = info.is_admin;
	}

	async function bootstrap() {
		isBooting = true;
		bootError = '';
		setBanner('normal', '');
		const loggedIn = await ensureAuthenticated();
		if (!loggedIn) {
			bootError = '正在跳转统一身份认证...';
			isBooting = false;
			return;
		}
		try {
			await loadUserInfo();
			await refreshStatus();
			startPolling();
		} catch (error) {
			bootError = await resolveErrorMessage(error, '初始化失败，请重试。');
		} finally {
			isBooting = false;
		}
	}

	async function submitPay() {
		payError = '';
		payToken = '';
		payQrDataUrl = '';
		const amount = parseAmount(payAmountInput);
		if (amount === null) {
			payError = '金额必须是大于等于 1 的正整数。';
			return;
		}
		if (amount > balance) {
			payError = '支付金额不能超过当前余额。';
			return;
		}
		payBusy = true;
		try {
			const token = await createPayment(amount);
			payToken = token;
			payQrDataUrl = await QRCode.toDataURL(token, {
				margin: 1,
				width: 640,
				color: {
					dark: '#0f0f0f',
					light: '#fffdf4'
				}
			});
			setBanner('success', '付款二维码已生成，请对方扫码收款。');
		} catch (error) {
			payError = await resolveErrorMessage(error, '生成付款二维码失败。');
			setBanner('error', payError);
		} finally {
			payBusy = false;
		}
	}

	async function submitReceive() {
		receiveError = '';
		receiveResult = null;
		const token = receiveTokenInput.trim();
		if (!token) {
			receiveError = '请先扫描二维码或输入付款 token。';
			return;
		}
		receiveBusy = true;
		try {
			receiveResult = await receivePayment(token);
			receiveTokenInput = '';
			await refreshStatus();
			setBanner('success', '收款成功，余额已更新。');
		} catch (error) {
			receiveError = await resolveErrorMessage(error, '收款失败，请确认 token 是否有效。');
			setBanner('error', receiveError);
		} finally {
			receiveBusy = false;
		}
	}

	async function submitIssue() {
		issueError = '';
		const amount = parseAmount(issueAmountInput);
		if (amount === null) {
			issueError = '发行金额必须是大于等于 1 的正整数。';
			return;
		}
		issueBusy = true;
		try {
			await issueCash(amount);
			issueAmountInput = '';
			await refreshStatus();
			setBanner('success', '发行成功，余额已更新。');
		} catch (error) {
			issueError = await resolveErrorMessage(error, '发行失败，请检查管理员权限。');
			setBanner('error', issueError);
		} finally {
			issueBusy = false;
		}
	}

	async function stopScanner() {
		if (scanner) {
			try {
				await scanner.stop();
			} catch {
				// Ignore stop failures and continue cleanup.
			}
			try {
				await scanner.clear();
			} catch {
				// Ignore clear failures and continue cleanup.
			}
			scanner = null;
		}
		scanActive = false;
	}

	async function startScanner() {
		scanError = '';
		receiveError = '';
		await stopScanner();
		scanner = new Html5Qrcode(SCANNER_ELEMENT_ID, { verbose: false });
		try {
			await scanner.start(
				{ facingMode: 'environment' },
				{ fps: 10, qrbox: 220 },
				(decodedText) => {
					receiveTokenInput = decodedText.trim();
					void stopScanner();
					void submitReceive();
				},
				() => {}
			);
			scanActive = true;
		} catch (error) {
			scanError = await resolveErrorMessage(error, '无法打开摄像头，请改用手动输入 token。');
			await stopScanner();
		}
	}

	onMount(() => {
		void bootstrap();
		return () => {
			stopPolling();
			void stopScanner();
		};
	});
</script>

{#if isBooting}
	<main class="boot-wrap">
		<h1>电子古币支付系统</h1>
		<p>正在连接系统，请稍候...</p>
	</main>
{:else if bootError && !userInfo}
	<main class="boot-wrap">
		<h1>电子古币支付系统</h1>
		<p>{bootError}</p>
		<button type="button" onclick={bootstrap}>重试</button>
	</main>
{:else}
	<main class="app-wrap">
		<section class="identity-card">
			<img src={avatarUrl} alt="用户头像" class="avatar" />
			<div class="identity-text">
				<p class="label">UID: {userInfo?.uid}</p>
				<div class="identity-head">
					<h2>{userInfo?.username || '未知用户'}</h2>
					<button type="button" class="logout-btn" onclick={logout}>退出登录</button>
				</div>
			</div>
			<div class="balance-wrap">
				<p class="label">账户余额</p>
				<p class="balance">{balance} 古币</p>
			</div>
		</section>

		{#if statusError}
			<p class="hint-text">{statusError}</p>
		{/if}

		{#if bannerText}
			<p class={`banner ${bannerTone}`}>{bannerText}</p>
		{/if}

		<section class="panel">
			<h3>支付古币</h3>
			<p class="desc">输入金额后生成付款二维码，交给收款方扫码。</p>
			<div class="row">
				<input
					type="text"
					inputmode="numeric"
					placeholder="金额（正整数）"
					bind:value={payAmountInput}
				/>
				<button type="button" onclick={submitPay} disabled={payBusy}>支付</button>
			</div>
			{#if payError}
				<p class="error-text">{payError}</p>
			{/if}
			{#if payQrDataUrl}
				<div class="qr-wrap">
					<img src={payQrDataUrl} alt="付款二维码" />
				</div>
				<p class="token-text">付款码: {payToken}</p>
			{/if}
		</section>

		<section class="panel">
			<h3>收古币</h3>
			<p class="desc">扫描付款方二维码完成收款。</p>
			<div class="row">
				<button type="button" onclick={startScanner} disabled={scanActive}>启动扫码</button>
				<button type="button" onclick={stopScanner} disabled={!scanActive}>停止扫码</button>
			</div>
			<div id={SCANNER_ELEMENT_ID} class="scanner-box"></div>
			{#if scanError}
				<p class="hint-text low-key">{scanError}</p>
			{/if}
			<label class="hint-text low-key" for="manual-token">手动输入付款码（备用）</label>
			<div class="row">
				<input id="manual-token" type="text" placeholder="付款码" bind:value={receiveTokenInput} />
				<button type="button" onclick={submitReceive} disabled={receiveBusy}>确认收款</button>
			</div>
			{#if receiveError}
				<p class="error-text">{receiveError}</p>
			{/if}
			{#if receiveResult}
				<div class="result-box">
					<p>付款人: {receiveResult.username}（UID: {receiveResult.from}）</p>
					<p>到账金额: {receiveResult.amount} 古币</p>
				</div>
			{/if}
		</section>

		{#if isAdmin}
			<section class="panel admin-panel">
				<h3>发行古币（管理员）</h3>
				<p class="desc">仅管理员可见，发行的古币将直接添加到当前账户。</p>
				<div class="row">
					<input
						type="text"
						inputmode="numeric"
						placeholder="发行金额（正整数）"
						bind:value={issueAmountInput}
					/>
					<button type="button" onclick={submitIssue} disabled={issueBusy}>发行</button>
				</div>
				{#if issueError}
					<p class="error-text">{issueError}</p>
				{/if}
			</section>
		{/if}

		<!--风格约束: 金黄-白-黑 / 无圆角 / 移动端优先-->
	</main>
{/if}

<style>
	:global(html, body) {
		margin: 0;
		padding: 0;
		min-height: 100%;
		background:
			linear-gradient(160deg, #f7e9b8 0%, #fffdf4 42%, #f2d46b 100%),
			repeating-linear-gradient(90deg, transparent 0, transparent 21px, rgb(17 17 17 / 3%) 22px);
		color: #111;
		font-family: 'Noto Serif SC', 'Songti SC', 'STSong', serif;
	}

	:global(*) {
		box-sizing: border-box;
		border-radius: 0 !important;
	}

	.boot-wrap {
		display: grid;
		place-items: center;
		gap: 12px;
		min-height: 100vh;
		padding: 24px;
		text-align: center;
	}

	.boot-wrap h1 {
		margin: 0;
		font-size: 30px;
		letter-spacing: 1px;
	}

	.boot-wrap p {
		margin: 0;
		font-size: 15px;
	}

	.app-wrap {
		width: min(100%, 760px);
		margin: 0 auto;
		padding: 86px 12px 20px;
		display: grid;
		gap: 10px;
	}

	.identity-card,
	.panel,
	.banner,
	.result-box {
		border: 1px solid #111;
		background: #fffdf4;
	}

	.identity-card {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 10px;
		padding: 12px;
	}

	.avatar {
		width: 62px;
		height: 62px;
		border: 1px solid #111;
		object-fit: cover;
		background: #fff;
	}

	.identity-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.identity-text h2 {
		margin: 2px 0 0;
		font-size: 20px;
	}

	.label {
		margin: 0;
		font-size: 12px;
		letter-spacing: 1px;
		text-transform: uppercase;
		color: #584c24;
	}

	.balance-wrap {
		grid-column: 1 / -1;
		border-top: 1px solid #111;
		padding-top: 8px;
	}

	.balance {
		margin: 3px 0 0;
		font-size: 28px;
		font-weight: 700;
		line-height: 1;
	}

	.banner {
		padding: 9px 10px;
		font-size: 14px;
	}

	.banner.normal {
		background: #f6efcf;
	}

	.banner.success {
		background: #f0d371;
	}

	.banner.error {
		background: #f8e2b3;
	}

	.panel {
		padding: 12px;
		display: grid;
		gap: 8px;
	}

	.panel h3 {
		margin: 0;
		font-size: 20px;
		letter-spacing: 1px;
	}

	.desc {
		margin: 0;
		font-size: 13px;
		color: #3f3f3f;
	}

	.row {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 8px;
	}

	input,
	button {
		height: 42px;
		border: 1px solid #111;
		background: #fff;
		color: #111;
		font-family: inherit;
		font-size: 16px;
		padding: 0 10px;
	}

	button {
		background: #d7a51a;
		font-weight: 700;
		min-width: 94px;
	}

	button:disabled {
		opacity: 0.6;
	}

	.logout-btn {
		height: 30px;
		min-width: 74px;
		font-size: 13px;
		padding: 0 8px;
		background: #fff6d9;
	}

	.error-text {
		margin: 0;
		color: #6f1400;
		font-size: 13px;
	}

	.hint-text {
		margin: 0;
		font-size: 12px;
		color: #4a4a4a;
	}

	.low-key {
		opacity: 0.82;
	}

	.qr-wrap {
		border: 1px solid #111;
		background: #fff;
		padding: 8px;
	}

	.qr-wrap img {
		display: block;
		width: 100%;
		height: auto;
	}

	.token-text {
		margin: 0;
		font-size: 12px;
		word-break: break-all;
	}

	.scanner-box {
		min-height: 250px;
		border: 1px solid #111;
		background: #fef8e6;
		padding: 8px;
	}

	.result-box {
		padding: 8px;
		font-size: 14px;
	}

	.result-box p {
		margin: 0;
	}

	.result-box p + p {
		margin-top: 6px;
	}

	.admin-panel {
		background: #fbf0cd;
	}

	.footer-note {
		margin: 4px 2px 0;
		font-size: 11px;
		color: #463f2e;
		text-align: center;
	}

	@media (min-width: 700px) {
		.app-wrap {
			padding: 96px 18px 24px;
			gap: 12px;
		}

		.identity-card {
			grid-template-columns: auto 1fr auto;
			align-items: center;
		}

		.balance-wrap {
			grid-column: auto;
			border-top: 0;
			border-left: 1px solid #111;
			padding-top: 0;
			padding-left: 10px;
		}

		.row {
			grid-template-columns: minmax(200px, 1fr) auto;
		}
	}
</style>
