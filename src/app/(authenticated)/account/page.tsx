import { Button, DescriptionList, PageHeader } from "@metacensus/library-ui";
import { useQuery } from "@tanstack/react-query";
import type { UserRecord } from "@metacensus/library-api";

import { useLogOut } from "@/components/Navbar";
import { cannotSignWords, noKeyWords, otherDeviceWords } from "@/components/shared/SignedWrite";
import { sessionKeyQuery } from "@/hooks/keys";
import { useCanSign } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { countryName } from "@/lib/countries";
import queryClient from "@/lib/queryClient";
import { LOGIN_PATH } from "@/lib/session";
import { Keys, recordedDate } from "./Keys";
import { useNavigate } from "@tanstack/react-router";

/** The member's details, as `GetSelf` holds them. */
function You({ self }: { self?: UserRecord }) {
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
              { label: "Recorded", value: recordedDate(self.recorded) },
            ]}
          />
        )}
      </div>
    </section>
  );
}

function SigningState() {
  const canSign = useCanSign();
  const { data: key } = useQuery(sessionKeyQuery, queryClient);
  const otherDevice = key?.otherDevice === true;
  return (
    <section aria-labelledby="signing-heading" className="mt-10">
      <h2 id="signing-heading" className="text-2xl font-medium">
        Signing on this session
      </h2>
      <p className="mt-2">
        {canSign === "checking"
          ? "Checking…"
          : canSign === "unread"
            ? cannotSignWords.unread
            : canSign === "no"
              ? noKeyWords
              : otherDevice
                ? otherDeviceWords
                : "This device holds a key of your account, so each button marked with a key asks it."}
      </p>
    </section>
  );
}

export default function Account() {
  const navigate = useNavigate();
  const logOut = useLogOut();
  const { data: self } = useSelf();
  return (
    <main className="mx-auto w-full max-w-lg">
      <PageHeader title="Account" />
      <You self={self} />
      <Keys />
      <SigningState />
      <section aria-labelledby="session-heading" className="mt-10">
        <h2 id="session-heading" className="text-2xl font-medium">
          Session
        </h2>
        <div className="mt-2">
          <Button onClick={() => void logOut(() => void navigate({ to: LOGIN_PATH }))}>Log out</Button>
        </div>
      </section>
    </main>
  );
}
