import { appName } from '../appName.ts'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import {
  authClient,
  claimHousehold,
  householdExists,
  isHouseholdMember,
  isRulesRefusal,
  joinFromInvite,
  type AuthUser,
  type FirebaseClient,
} from 'data-platform/client'
import { Button } from 'household-ui/ui/Button.tsx'
import { ResetConfigButton, type ResetConfigButtonProps, type ResetTrigger } from '../setup/ResetConfigButton.tsx'
import { CentredCard } from 'household-ui/ui/CentredCard.tsx'
import { GoogleMark } from './GoogleMark.tsx'

export interface AuthGateProps {
  client: FirebaseClient
  /** Forgets the stored Firebase configuration; offered on the screens a device with a bad configuration gets stuck on. */
  onResetConfig: ResetConfigButtonProps['onResetConfig']
  /** What a signed-in Member sees; given the Member's account when a function. */
  children: ComponentChildren | ((user: AuthUser) => ComponentChildren)
}

type AuthGateState =
  | { status: 'checking' }
  | { status: 'signed-out' }
  | { status: 'claim-available'; user: AuthUser }
  | { status: 'non-member'; user: AuthUser }
  | { status: 'unreachable'; user: AuthUser }
  | { status: 'member'; user: AuthUser }

/** Gates `children` behind Google sign-in, household first-claim, and membership. */
export function AuthGate({ client, onResetConfig, children }: AuthGateProps) {
  const [state, setState] = useState<AuthGateState>({ status: 'checking' })

  /** Counts the lookups started, sign-outs seen and unmounts; a lookup or claim may set state only while it still holds the latest count. */
  const stateGeneration = useRef(0)
  const discardPendingWork = () => {
    stateGeneration.current++
  }

  /** Returns a setter that applies a state only while no lookup, sign-out or unmount has happened since this call. */
  const captureGuardedSetter = () => {
    const generation = stateGeneration.current
    return (next: AuthGateState) => {
      if (generation === stateGeneration.current) setState(next)
    }
  }

  const resolveMembership = useCallback(
    async (user: AuthUser) => {
      discardPendingWork()
      const setIfCurrent = captureGuardedSetter()
      try {
        setIfCurrent(await lookUpMembership(client, user))
      } catch (error) {
        setIfCurrent(isRulesRefusal(error) ? { status: 'non-member', user } : { status: 'unreachable', user })
      }
    },
    [client],
  )

  useEffect(() => {
    const unwatch = authClient(client.app).onAuthChange((user) => {
      if (user === null) {
        discardPendingWork()
        setState({ status: 'signed-out' })
        return
      }
      void resolveMembership(user)
    })
    return () => {
      discardPendingWork()
      unwatch()
    }
  }, [client, resolveMembership])

  switch (state.status) {
    case 'checking':
      return null

    case 'signed-out':
      return (
        <CentredCard appName={appName} title="Sign in">
          <Button onClick={() => void authClient(client.app).signIn()}>
            <GoogleMark />
            Sign in with Google
          </Button>
          <ResetConfigRow onResetConfig={onResetConfig} />
        </CentredCard>
      )

    case 'claim-available':
      return (
        <CentredCard appName={appName} title="Claim this Household">
          <p>No one has claimed this Household yet.</p>
          <Button
            onClick={async () => {
              const setIfCurrent = captureGuardedSetter()
              await claimHousehold(client.db, state.user.uid, state.user.email)
              setIfCurrent({ status: 'member', user: state.user })
            }}
          >
            Claim Household
          </Button>
        </CentredCard>
      )

    case 'non-member':
      return (
        <CentredCard appName={appName} title="Not a member">
          <p>Signed in as {state.user.email}.</p>
          <p>Ask the Owner to invite {state.user.email}, then sign in again.</p>
          <SignOutButton app={client.app} />
          <ResetConfigRow onResetConfig={onResetConfig} />
        </CentredCard>
      )

    case 'unreachable':
      return (
        <CentredCard appName={appName} title="Couldn't reach your Household">
          <p>Check your connection and try again.</p>
          <Button
            onClick={() => {
              setState({ status: 'checking' })
              void resolveMembership(state.user)
            }}
          >
            Retry
          </Button>
          <SignOutButton app={client.app} />
          <ResetConfigRow onResetConfig={onResetConfig} />
        </CentredCard>
      )

    case 'member':
      return <>{typeof children === 'function' ? children(state.user) : children}</>
  }
}

/** Resolves which gate state `user` belongs in; rejects when the Household cannot be reached. */
async function lookUpMembership(
  { db }: FirebaseClient,
  user: AuthUser,
): Promise<Extract<AuthGateState, { status: 'claim-available' | 'member' | 'non-member' }>> {
  if (!(await householdExists(db))) return { status: 'claim-available', user }
  if (await isHouseholdMember(db, user.uid)) return { status: 'member', user }
  const joined = await joinFromInvite(db, user.uid, user.email)
  return joined ? { status: 'member', user } : { status: 'non-member', user }
}

function SignOutButton({ app }: { app: FirebaseClient['app'] }) {
  return (
    <Button variant="tonal" onClick={() => void authClient(app).signOut()}>
      Sign out
    </Button>
  )
}

const startOverTrigger: ResetTrigger = { label: 'Start over', accessibleName: "Start over: reset this device's Firebase configuration" }

function ResetConfigRow({ onResetConfig }: Pick<ResetConfigButtonProps, 'onResetConfig'>) {
  return (
    <p>
      Set up for a different Household? <ResetConfigButton onResetConfig={onResetConfig} trigger={startOverTrigger} />
    </p>
  )
}
