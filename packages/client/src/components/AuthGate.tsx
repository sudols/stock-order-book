import { useEffect, useId, useRef, useState } from 'react';
import {
	createUserWithEmailAndPassword,
	signInWithEmailAndPassword,
} from 'firebase/auth';
import { Turnstile } from '@marsidev/react-turnstile';
import { X } from 'lucide-react';
import { auth, resolveIsAdminUser } from '../firebase';
import { useStore } from '../store';
import { API_URL } from '../trpc';
import { trackGrowthEvent } from '../lib/growth';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface AuthGateProps {
	mode?: 'modal' | 'page';
}

export function AuthGate({ mode = 'page' }: AuthGateProps) {
	const setUser = useStore((s) => s.setUser);
	const authModalOpen = useStore((s) => s.authModalOpen);
	const authModalReason = useStore((s) => s.authModalReason);
	const authModalMode = useStore((s) => s.authModalMode);
	const closeAuthModal = useStore((s) => s.closeAuthModal);

	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [isSignUp, setIsSignUp] = useState(mode === 'modal');
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

	const dialogRef = useRef<HTMLDialogElement>(null);
	const titleId = useId();
	const emailId = useId();
	const passwordId = useId();

	const isModal = mode === 'modal';

	useEffect(() => {
		if (!isModal) return;
		const dialog = dialogRef.current;
		if (!dialog) return;

		if (authModalOpen) {
			setError(null);
			setIsSignUp(authModalMode === 'signup');
			if (!dialog.open) {
				dialog.showModal();
			}
		} else if (dialog.open) {
			dialog.close();
		}
	}, [isModal, authModalOpen, authModalMode]);

	useEffect(() => {
		if (!isModal) return;
		const dialog = dialogRef.current;
		if (!dialog) return;

		const handleNativeClose = () => {
			dialog.returnValue = '';
			closeAuthModal();
		};
		dialog.addEventListener('close', handleNativeClose);

		let cleanupFallback: (() => void) | undefined;
		if (!('closedBy' in HTMLDialogElement.prototype)) {
			const isOutside = (e: PointerEvent) => {
				const r = dialog.getBoundingClientRect();
				return (
					e.clientX < r.left ||
					e.clientX > r.right ||
					e.clientY < r.top ||
					e.clientY > r.bottom
				);
			};
			let pressedOutside = false;
			const onDown = (e: PointerEvent) => {
				pressedOutside = isOutside(e);
			};
			const onUp = (e: PointerEvent) => {
				if (pressedOutside && isOutside(e)) {
					dialog.close();
				}
				pressedOutside = false;
			};
			dialog.addEventListener('pointerdown', onDown);
			dialog.addEventListener('pointerup', onUp);
			cleanupFallback = () => {
				dialog.removeEventListener('pointerdown', onDown);
				dialog.removeEventListener('pointerup', onUp);
			};
		}

		return () => {
			dialog.removeEventListener('close', handleNativeClose);
			cleanupFallback?.();
		};
	}, [isModal, closeAuthModal]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!auth) {
			setError('Firebase is not configured');
			return;
		}
		if (!turnstileToken) {
			setError('Please complete the security check.');
			return;
		}

		setLoading(true);
		setError(null);

		try {
			// 1. Verify Turnstile token with our backend
			const verifyRes = await fetch(`${API_URL}/api/verify-turnstile`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ token: turnstileToken }),
			});
			const verifyData = await verifyRes.json();
			if (!verifyData.success) {
				throw new Error(verifyData.error || 'Security check failed.');
			}

			// 2. Proceed with Firebase Auth
			const cred = isSignUp
				? await createUserWithEmailAndPassword(auth, email, password)
				: await signInWithEmailAndPassword(auth, email, password);

			if (isSignUp) {
				trackGrowthEvent('activation_signup', {
					meta: { method: 'firebase_email' },
				});
			}

			const isAdmin = await resolveIsAdminUser(cred.user, true);

			setUser(cred.user, isAdmin);
			if (isModal) {
				closeAuthModal();
			}
		} catch (err: any) {
			setError(err.message?.replace('Firebase: ', '') || 'Auth failed');
			setTurnstileToken(null);
		} finally {
			setLoading(false);
		}
	};

	const cardContent = (
		<Card className="w-full max-w-sm border-0 shadow-none sm:border sm:shadow-sm">
			<CardHeader className="space-y-2 text-center relative">
				{isModal && (
					<Button
						type="button"
						variant="ghost"
						size="icon"
						onClick={closeAuthModal}
						aria-label="Close sign in dialog"
						className="absolute right-2 top-2 h-8 w-8"
					>
						<X className="h-4 w-4" aria-hidden="true" />
					</Button>
				)}
				<CardTitle className="text-xl">
					<h1 id={titleId} className="text-xl font-semibold">
						Glass-Box Simulator
					</h1>
				</CardTitle>
				<CardDescription>
					{authModalReason ||
						(isSignUp
							? 'Create a free account to trade with virtual cash & unlock AI Tutor'
							: 'Sign in to place orders, control bots & use AI Tutor')}
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				{!auth && (
					<Alert variant="destructive">
						<AlertDescription>
							Firebase is not configured. Please check your environment variables.
						</AlertDescription>
					</Alert>
				)}

				<form onSubmit={handleSubmit} className="space-y-4">
					<div className="space-y-1.5">
						<Label htmlFor={emailId}>Email</Label>
						<Input
							id={emailId}
							type="email"
							inputMode="email"
							autoComplete="email"
							required
							autoFocus={isModal && authModalOpen}
							disabled={!auth}
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							placeholder="you@example.com"
						/>
					</div>

					<div className="space-y-1.5">
						<Label htmlFor={passwordId}>Password</Label>
						<Input
							id={passwordId}
							type="password"
							autoComplete={isSignUp ? 'new-password' : 'current-password'}
							required
							minLength={6}
							disabled={!auth}
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							placeholder="********"
						/>
					</div>

					{(!isModal || authModalOpen) && (
						<div className="space-y-1.5 flex justify-center py-2">
							<Turnstile
								siteKey={
									import.meta.env.VITE_TURNSTILE_SITE_KEY ||
									'1x00000000000000000000AA'
								}
								onSuccess={setTurnstileToken}
								options={{ theme: 'light' }}
							/>
						</div>
					)}

					{error && (
						<Alert variant="destructive">
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}

					<Button
						type="submit"
						disabled={loading || !auth || !turnstileToken}
						className="w-full"
					>
						{loading ? 'Loading...' : isSignUp ? 'Create Free Account' : 'Sign In'}
					</Button>
				</form>

				<Button
					type="button"
					variant="ghost"
					onClick={() => {
						setIsSignUp(!isSignUp);
						setError(null);
					}}
					className="w-full text-xs text-muted-foreground"
				>
					{isSignUp
						? 'Already have an account? Sign in'
						: "Don't have an account? Sign up free"}
				</Button>
			</CardContent>
		</Card>
	);

	if (isModal) {
		return (
			<dialog
				ref={dialogRef}
				{...({ closedby: 'any' } as any)}
				aria-labelledby={titleId}
				className="m-auto w-full max-w-sm rounded-xl border bg-background p-0 text-foreground shadow-2xl"
			>
				{cardContent}
			</dialog>
		);
	}

	return (
		<div className="relative flex min-h-screen items-center justify-center p-4">
			{cardContent}
		</div>
	);
}
