<script lang="ts">
	import { Trash2, UserPlus, Users } from '@lucide/svelte';
	import PrimaryActionButton from '$lib/components/ui/PrimaryActionButton.svelte';
	import { submitSettingsAction, type SettingsCompany, type SettingsMember } from './types';

	interface Props {
		activeCompany: SettingsCompany;
		members: SettingsMember[];
	}

	let { activeCompany, members }: Props = $props();

	let inviteEmail = $state('');
	let inviteCanManage = $state(false);
	let isInviting = $state(false);
	let busyMemberId = $state<string | null>(null);
	let feedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);

	async function handleInvite(e: Event) {
		e.preventDefault();
		if (isInviting || !inviteEmail.trim()) return;
		isInviting = true;
		feedback = null;

		const form = new FormData();
		form.append('companyId', activeCompany.id);
		form.append('email', inviteEmail.trim());
		if (inviteCanManage) form.append('canManageCategories', 'true');

		const res = await submitSettingsAction('addMember', form);
		isInviting = false;

		if (res.ok) {
			inviteEmail = '';
			inviteCanManage = false;
			feedback = { type: 'success', text: 'Team member added to company.' };
		} else {
			feedback = { type: 'error', text: res.error || 'Could not invite member.' };
		}
	}

	async function handleTogglePermission(member: SettingsMember) {
		if (busyMemberId) return;
		busyMemberId = member.id;
		feedback = null;

		const form = new FormData();
		form.append('companyId', activeCompany.id);
		form.append('memberId', member.id);
		form.append('canManageCategories', String(!member.canManageCategories));

		const res = await submitSettingsAction('toggleMemberCategoryPermission', form);
		busyMemberId = null;

		if (!res.ok) {
			feedback = { type: 'error', text: res.error || 'Could not update member permissions.' };
		}
	}

	async function handleRemove(memberId: string) {
		if (busyMemberId) return;
		busyMemberId = memberId;
		feedback = null;

		const form = new FormData();
		form.append('companyId', activeCompany.id);
		form.append('memberId', memberId);

		const res = await submitSettingsAction('removeMember', form);
		busyMemberId = null;

		feedback = res.ok
			? { type: 'success', text: 'Member removed from company.' }
			: { type: 'error', text: res.error || 'Could not remove member.' };
	}
</script>

{#if !activeCompany.isPersonal}
	<section
		aria-labelledby="members-heading"
		class="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
	>
		<div class="flex items-center gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
			<div
				class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
			>
				<Users class="h-5 w-5" aria-hidden="true" />
			</div>
			<div>
				<h2 id="members-heading" class="text-base font-bold text-slate-900 dark:text-white">
					Team Members ({activeCompany.name})
				</h2>
				<p class="text-xs text-slate-600 dark:text-slate-400">
					Invite registered Brickwork users and control category management permissions.
				</p>
			</div>
		</div>

		{#if feedback}
			<div
				role={feedback.type === 'error' ? 'alert' : 'status'}
				class="rounded-xl border px-4 py-3 text-xs font-semibold {feedback.type === 'error'
					? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
					: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'}"
			>
				{feedback.text}
			</div>
		{/if}

		{#if activeCompany.isOwner}
			<form
				onsubmit={handleInvite}
				class="space-y-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50"
			>
				<div class="flex flex-col gap-3 sm:flex-row sm:items-end">
					<div class="flex-1">
						<label
							for="invite-member-email"
							class="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300"
						>
							Member Email Address
						</label>
						<input
							id="invite-member-email"
							type="email"
							required
							bind:value={inviteEmail}
							placeholder="colleague@company.co.za"
							class="input-bordered input h-12 w-full bg-white text-sm text-slate-900 dark:bg-slate-800 dark:text-slate-100"
						/>
					</div>
					<PrimaryActionButton type="submit" loading={isInviting} fullWidth={false}>
						{#snippet leadingIcon()}
							<UserPlus class="h-4 w-4" aria-hidden="true" />
						{/snippet}
						Invite Member
					</PrimaryActionButton>
				</div>

				<label
					for="invite-can-manage"
					class="flex min-h-12 cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300"
				>
					<input
						id="invite-can-manage"
						type="checkbox"
						bind:checked={inviteCanManage}
						class="checkbox checkbox-sm"
					/>
					<span>Allow this member to create, edit, and delete spend categories</span>
				</label>
			</form>
		{/if}

		{#if members.length === 0}
			<p class="text-xs text-slate-600 dark:text-slate-400">No additional team members yet.</p>
		{:else}
			<div
				class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
			>
				{#each members as member (member.id)}
					<div class="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
						<div class="min-w-0">
							<p class="truncate text-sm font-bold text-slate-900 dark:text-white">
								{member.userName}
							</p>
							<p class="truncate text-xs text-slate-600 dark:text-slate-400">{member.userEmail}</p>
						</div>

						{#if activeCompany.isOwner}
							<div class="flex flex-wrap items-center gap-2">
								<label
									for="perm-{member.id}"
									class="flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
								>
									<input
										id="perm-{member.id}"
										type="checkbox"
										checked={member.canManageCategories}
										disabled={busyMemberId === member.id}
										onchange={() => handleTogglePermission(member)}
										class="toggle toggle-primary toggle-xs"
									/>
									<span>Manage Categories</span>
								</label>

								<button
									type="button"
									disabled={busyMemberId === member.id}
									onclick={() => handleRemove(member.id)}
									aria-label="Remove {member.userName}"
									class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
								>
									<Trash2 class="h-4 w-4" aria-hidden="true" />
								</button>
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	</section>
{/if}
