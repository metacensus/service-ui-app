import { Header, KeyIcon, Menu, Nav, useToast } from "@metacensus/library-ui";
import { FC } from "react";
import { type KeyAttention, useKeyAttention } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { apiClient } from "@/lib/apiClient";
import { failureText, reportFailure } from "@/lib/failure";
import { del } from "@/lib/indexdb";
import queryClient from "@/lib/queryClient";
import { publicUrl } from "@/lib/publicUrl";
import { routes } from "@/lib/routes";
import { useRouterLink } from "@/lib/routerLink";
import { closeKeyWarning, LOGIN_PATH } from "@/lib/session";
import { useLocation, useNavigate } from "@tanstack/react-router";

export const APP_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/topics", label: "Topics" },
];

type Toasts = ReturnType<typeof useToast>;

// Clearing local state after an accepted logout is best effort; a refused logout offers a retry.
export const logOut = async (toLogIn: () => void, toast: Toasts): Promise<void> => {
  try {
    await apiClient.logout();
  } catch (error) {
    reportFailure(error, "Logging out failed.");
    toast.show({
      title: "Failed to log out.",
      body: failureText(error, {}, "You are still signed in. Try again in a moment."),
      tone: "problem",
      action: { label: "Try again", onAction: () => void logOut(toLogIn, toast) },
    });
    return;
  }
  try {
    queryClient.clear();
  } catch (error) {
    reportFailure(error, "Clearing the query cache failed.");
  }
  closeKeyWarning();
  try {
    await del("recentlyViewedTopics");
  } catch (error) {
    reportFailure(error, "Clearing the recently viewed topics failed.");
  }
  toLogIn();
};

/** Log out, offering a retry in a toast when the server refuses. */
export function useLogOut(): (toLogIn: () => void) => Promise<void> {
  const toast = useToast();
  return (toLogIn) => logOut(toLogIn, toast);
}

const attentionWords: Record<KeyAttention, string> = {
  "second-key": "add a second key",
  "no-device-key": "no key on this device",
};

const Navbar: FC = () => {
  const pathName = useLocation({ select: (location) => decodeURIComponent(location.pathname) });
  const navigate = useNavigate();
  const logOut = useLogOut();

  const routerLink = useRouterLink();
  const userName = useSelf().data?.name;
  const attention = useKeyAttention();
  const name = userName ?? "Account";
  const words = attention && attentionWords[attention];
  const home = routerLink("/dashboard");
  const links = [
    ...APP_LINKS.map((link) => ({ ...link, linkProps: routerLink(link.href).linkProps })),
    { href: publicUrl("/stewards"), label: "About" },
  ];

  return (
    <Header
      homeHref={home.href}
      homeLinkProps={home.linkProps}
      nav={
        <Nav
          links={links.map((link) => ({
            ...link,
            current: pathName.includes(link.href),
          }))}
        />
      }
      actions={
        <Menu
          trigger={
            <>
              {name}
              {words && <KeyIcon className="text-(--mc-tone-caution-ink)" />}
            </>
          }
          label={words ? `${name}: ${words}` : undefined}
          align="end"
          items={[
            { id: "account", label: words ? `Account: ${words}` : "Account" },
            { id: "log-out", label: "Log out" },
          ]}
          onAction={(id) => (id === "account" ? void navigate({ to: routes.app.account }) : void logOut(() => void navigate({ to: LOGIN_PATH })))}
        />
      }
    />
  );
};

export default Navbar;
