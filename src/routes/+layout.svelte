<script lang="ts">
	import favicon from '$lib/assets/favicon.jpg';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="brand-fixed" aria-label="电子古币标识">
	<img src={favicon} alt="电子古币" />
</div>

{@render children()}

<style>
	.brand-fixed {
		position: fixed;
		top: 10px;
		right: 10px;
		z-index: 1000;
		border: 1px solid #111;
		background: #fff;
		padding: 4px;
		box-shadow: 0 0 0 1px #d5a30d;
	}

	.brand-fixed img {
		display: block;
		width: 44px;
		height: 44px;
		object-fit: cover;
		image-rendering: auto;
	}

	@media (min-width: 768px) {
		.brand-fixed {
			top: 14px;
			right: 14px;
		}

		.brand-fixed img {
			width: 52px;
			height: 52px;
		}
	}
</style>
