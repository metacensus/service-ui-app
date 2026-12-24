import { Button, DescriptionList, longDate, PageHeader } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import type { UserRecord } from "@metacensus/library-api";

import { logOut } from "@/components/Navbar";
import { noKeyWords, otherDeviceWords, sessionKeyQuery } from "@/components/shared/SignedWrite";
import { canSignQuery } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { countryName } from "@/lib/countries";
import { useRouterLink } from "@/lib/routerLink";
import { useRouter } from "@/lib/next-navigation-compat";
import queryClient from "@/lib/queryClient";
import { routes } from "@/lib/routes";
import { LOGIN_PATH } from "@/lib/session";
import { Keys } from "./Keys";

/** The member's details, as `GetSelf` holds them. */
export function You({ self }: { self?: UserRecord }) {
  return (
    <section aria-labelledby="you-heading" className="mt-8">
      <h2 id="you-heading" className="text-2xl font-medium">
        You
      </h2>
      <div className="mt-2">
        {self && (
          <DescriptionList
            items={[
              { label: "Name", value: self.name },
              { label: "Email", value: self.email },
              { label: "Country", value: self.country ? countryName(self.country) : "Not given" },
              { label: "Recorded", value: self.recorded ? longDate(new Date(self.recorded)) : "Not recorded" },
            ]}
          />
        )}
      </div>
    </section>
  );
}

/** What the session's key does for the member's signing buttons, ending in the way to approve another device when it can sign. */
export function SigningState({ canSign, otherDevice }: { canSign?: boolean; otherDevice: boolean }) {
  const approve = useRouterLink()(routes.app.approveDevice);
  return (
    <section aria-labelledby="signing-heading" className="mt-10">
      <h2 id="signing-heading" className="text-2xl font-medium">
        Signing on this session
      </h2>
      <p className="mt-2">
        {canSign === undefined
          ? "Checking…"
          : !canSign
            ? noKeyWords
            : otherDevice
              ? otherDeviceWords
              : "This device holds a key of your account, so each button marked with a key asks it."}
      </p>
      {canSign && (
        <p className="mt-2">
          <a href={approve.href} {...approve.linkProps} className="underline">
            Approve a device
          </a>
        </p>
      )}
    </section>
  );
}

export default function Account() {
  const router = useRouter();
  const { data: self } = useSelf();
  const { data: canSign } = useQuery(canSignQuery, queryClient);
  const { data: key } = useQuery(sessionKeyQuery, queryClient);
  return (
    <main className="mx-auto w-full max-w-lg">
      <PageHeader title="Account" />
      <You self={self} />
      <Keys />
      <SigningState canSign={canSign} otherDevice={key?.otherDevice === true} />
      <section aria-labelledby="session-heading" className="mt-10">
        <h2 id="session-heading" className="text-2xl font-medium">
          Session
        </h2>
        <div className="mt-2">
          <Button onClick={() => void logOut(() => router.push(LOGIN_PATH))}>Log out</Button>
        </div>
      </section>
    </main>
  );
}
