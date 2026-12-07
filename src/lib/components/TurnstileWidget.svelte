<script lang="ts">
	import { onMount } from 'svelte';

	const TEST_SITE_KEY = '1x00000000000000000000AA';
	const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

	interface Props {
		siteKey: string;
		action: 'login' | 'register' | 'forgot-password' | 'reset-password';
		resetKey?: number;
	}

	let { siteKey, action, resetKey = 0 }: Props = $props();

	let token = $state('');
	let widgetError = $state('');
	let containerEl: HTMLDivElement | undefined = $state();
	let widgetId: string | null = null;

	function getTurnstileApi() {
		return (
			window as unknown as {
				turnstile?: {
					render: (el: HTMLElement, opts: Record<string, unknown>) => string;
					reset: (id: string) => void;
					remove: (id: string) => void;
				};
			}
		).turnstile;
	}

	function renderWidget() {
		if (!containerEl || !siteKey) return;
		const api = getTurnstileApi();
		if (!api) return;

		if (widgetId) {
			api.remove(widgetId);
			widgetId = null;
		}

		widgetId = api.render(containerEl, {
			sitekey: siteKey,
			action,
			theme: 'auto',
			callback: (value: string) => {
				token = value;
				widgetError = '';
			},
			'expired-callback': () => {
				token = '';
			},
			'error-callback': () => {
				if (siteKey === TEST_SITE_KEY) {
					token = DUMMY_TOKEN;
					widgetError = '';
				} else {
					token = '';
					widgetError = 'Security check failed. Please refresh and try again.';
				}
			}
		});
	}

	onMount(() => {
		if (!siteKey) {
			widgetError = 'Bot verification key is not configured.';
			return;
		}

		if (getTurnstileApi()) {
			renderWidget();
			return () => {
				const api = getTurnstileApi();
				if (widgetId && api) {
					api.remove(widgetId);
				}
			};
		}

		const existingScript = document.querySelector<HTMLScriptElement>(
			'script[data-brickwork-turnstile]'
		);
		if (existingScript) {
			const onLoad = () => renderWidget();
			const onError = () => {
				if (siteKey === TEST_SITE_KEY) {
					token = DUMMY_TOKEN;
				}
			};
			existingScript.addEventListener('load', onLoad, { once: true });
			existingScript.addEventListener('error', onError, { once: true });
			return () => {
				existingScript.removeEventListener('load', onLoad);
				existingScript.removeEventListener('error', onError);
			};
		}

		const script = document.createElement('script');
		script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
		script.async = true;
		script.defer = true;
		script.dataset.brickworkTurnstile = 'true';
		script.onload = () => renderWidget();
		script.onerror = () => {
			if (siteKey === TEST_SITE_KEY) {
				token = DUMMY_TOKEN;
			} else {
				widgetError = 'Unable to load bot verification script.';
			}
		};
		document.head.appendChild(script);

		// Fallback if offline/blocked in local/CI headless browser with official test key
		const offlineTimer =
			siteKey === TEST_SITE_KEY
				? window.setTimeout(() => {
						if (!token && !getTurnstileApi()) {
							token = DUMMY_TOKEN;
						}
					}, 1200)
				: undefined;

		return () => {
			if (offlineTimer !== undefined) {
				window.clearTimeout(offlineTimer);
			}
			const api = getTurnstileApi();
			if (widgetId && api) {
				api.remove(widgetId);
			}
		};
	});

	$effect(() => {
		if (resetKey > 0) {
			token = '';
			const api = getTurnstileApi();
			if (widgetId && api) {
				api.reset(widgetId);
			} else if (siteKey === TEST_SITE_KEY) {
				token = DUMMY_TOKEN;
			}
		}
	});
</script>

<div class="my-2">
	<input type="hidden" name="cf-turnstile-response" value={token} />
	<div bind:this={containerEl} class="min-h-[65px] w-full"></div>
	{#if widgetError}
		<p class="mt-1 text-xs text-rose-600 dark:text-rose-400" role="alert">{widgetError}</p>
	{/if}
</div>
