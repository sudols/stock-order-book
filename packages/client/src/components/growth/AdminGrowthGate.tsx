import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { signOut } from 'firebase/auth';
import { ArrowLeft, Lock, ShieldAlert } from 'lucide-react';
import { auth } from '../../firebase';
import { useStore } from '../../store';
import { Button } from '@/components/ui/button';
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from '@/components/ui/card';

interface AdminGrowthGateProps {
	children: ReactNode;
}

export function AdminGrowthGate({ children }: AdminGrowthGateProps) {
	const user = useStore((s) => s.user);
	const isAdmin = useStore((s) => s.isAdmin);
	const authReady = useStore((s) => s.authReady);
	const setUser = useStore((s) => s.setUser);
	const openAuthModal = useStore((s) => s.openAuthModal);

	if (!authReady) {
		return (
			<div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-muted-foreground">
				Verifying administrator access...
			</div>
		);
	}

	if (!user) {
		return (
			<div className="mx-auto max-w-md px-4 py-16">
				<Card>
					<CardHeader className="space-y-2 text-center">
						<div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-muted">
							<Lock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
						</div>
						<CardTitle>Admin Authentication Required</CardTitle>
						<CardDescription>
							The Growth &amp; SEO inspector is restricted to administrators. Sign in with an
							admin account to continue.
						</CardDescription>
					</CardHeader>
					<CardContent className="flex flex-col gap-2">
						<Button
							type="button"
							onClick={() =>
								openAuthModal(
									'Sign in with an administrator account to access Growth & SEO telemetry.',
									'signin',
								)
							}
						>
							Sign In as Admin
						</Button>
						<Button asChild variant="outline">
							<Link to="/" className="gap-1.5">
								<ArrowLeft className="h-4 w-4" aria-hidden="true" />
								Back to Live Market
							</Link>
						</Button>
					</CardContent>
				</Card>
			</div>
		);
	}

	if (!isAdmin) {
		return (
			<div className="mx-auto max-w-md px-4 py-16">
				<Card>
					<CardHeader className="space-y-2 text-center">
						<div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-destructive/10">
							<ShieldAlert className="h-5 w-5 text-destructive" aria-hidden="true" />
						</div>
						<CardTitle>Administrator Access Only</CardTitle>
						<CardDescription>
							Signed in as{' '}
							<span className="font-mono text-foreground">{user.email ?? user.uid}</span>, which
							does not have admin privileges for Growth &amp; SEO.
						</CardDescription>
					</CardHeader>
					<CardContent className="flex flex-col gap-2">
						<Button
							type="button"
							variant="default"
							onClick={async () => {
								if (auth) {
									await signOut(auth);
								}
								setUser(null, false);
								openAuthModal(
									'Sign in with an administrator account to access Growth & SEO telemetry.',
									'signin',
								);
							}}
						>
							Switch to Admin Account
						</Button>
						<Button asChild variant="outline">
							<Link to="/" className="gap-1.5">
								<ArrowLeft className="h-4 w-4" aria-hidden="true" />
								Back to Live Market
							</Link>
						</Button>
					</CardContent>
				</Card>
			</div>
		);
	}

	return <>{children}</>;
}
