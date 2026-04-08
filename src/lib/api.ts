export interface UserInfoRep {
	uid: number;
	cash: number;
	is_admin: boolean;
	username: string;
	avatar: string;
}

export interface UserSel {
	id: number;
	cash: number;
	is_admin: boolean;
}

export interface PayConfirmRep {
	from: number;
	username: string;
	amount: number;
}

export class ApiError extends Error {
	status: number;

	constructor(status: number, message: string) {
		super(message || `HTTP ${status}`);
		this.status = status;
	}
}

function getAuthToken(): string | null {
	if (typeof window === 'undefined') {
		return null;
	}
	return localStorage.getItem('token');
}

function withAuthHeaders(headers?: HeadersInit): Headers {
	const finalHeaders = new Headers(headers);
	const token = getAuthToken();
	if (token) {
		finalHeaders.set('Authorization', token);
	}
	return finalHeaders;
}

async function parseError(response: Response): Promise<ApiError> {
	let message = response.statusText;
	try {
		message = (await response.text()) || message;
	} catch {
		// Ignore parse errors and keep status text fallback.
	}
	return new ApiError(response.status, message);
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
	const response = await fetch(path, {
		...init,
		headers: withAuthHeaders(init?.headers)
	});
	if (!response.ok) {
		throw await parseError(response);
	}
	return (await response.json()) as T;
}

async function requestText(path: string, init?: RequestInit): Promise<string> {
	const response = await fetch(path, {
		...init,
		headers: withAuthHeaders(init?.headers)
	});
	if (!response.ok) {
		throw await parseError(response);
	}
	return await response.text();
}

async function requestVoid(path: string, init?: RequestInit): Promise<void> {
	const response = await fetch(path, {
		...init,
		headers: withAuthHeaders(init?.headers)
	});
	if (!response.ok) {
		throw await parseError(response);
	}
}

export async function getUserInfo(): Promise<UserInfoRep> {
	return await requestJson<UserInfoRep>('/api/userinfo', {
		method: 'GET'
	});
}

export async function getStatus(): Promise<UserSel> {
	return await requestJson<UserSel>('/api/status', {
		method: 'GET'
	});
}

export async function createPayment(amount: number): Promise<string> {
	return await requestText('/api/pay', {
		method: 'POST',
		headers: {
			'content-type': 'application/json'
		},
		body: JSON.stringify({ amount })
	});
}

export async function receivePayment(token: string): Promise<PayConfirmRep> {
	return await requestJson<PayConfirmRep>('/api/receive', {
		method: 'POST',
		headers: {
			'content-type': 'application/json'
		},
		body: JSON.stringify({ token })
	});
}

export async function issueCash(amount: number): Promise<void> {
	await requestVoid('/api/issue', {
		method: 'POST',
		headers: {
			'content-type': 'application/json'
		},
		body: JSON.stringify({ amount })
	});
}