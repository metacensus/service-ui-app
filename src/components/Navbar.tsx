import { ApiError } from "@metacensus/library-api";
import { Header, KeyIcon, Menu, Nav } from "@metacensus/library-ui";
import { FC } from "react";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/hooks/use-toast";
import { type KeyAttention, useKeyAttention } from "@/hooks/useCanSign";
import { useSelf } from "@/hooks/useGetUserId";
import { apiClient } from "@/lib/apiClient";
import { del } from "@/lib/indexdb";
import queryClient from "@/lib/queryClient";
import { publicUrl } from "@/lib/publicUrl";
import { routes } from "@/lib/routes";
import { useRouterLink } from "@/lib/routerLink";
import { LOGIN_PATH } from "@/lib/session";
import { useLocation, useNavigate } from "@tanstack/react-router";

export const APP_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/topics", label: "Topics" },
  { href: "/contributors", label: "Contributors" },
];

/**
 * Clearing local state after an accepted logout is best effort; a refused logout offers a retry. A 401 is a session
 * the server already ended, as a key revocation ends every session of its account, so it logs out as accepted.
 */
export const logOut = async (toLogIn: () => void): Promise<void> => {
  try {
    await apiClient.logout();
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) {
      console.error(error);
      toast({
        variant: "destructive",
        title: "Failed to log out.",
        description: "You are still signed in. Try again in a moment.",
        action: (
          <ToastAction altText="Try again" onClick={() => void logOut(toLogIn)}>
            Try again
          </ToastAction>
        ),
      });
      return;
    }
  }
  try {
    queryClient.clear();
  } catch (error) {
    console.error(error);
  }
  try {
    await del("recentlyViewedTopics");
  } catch (error) {
    console.error(error);
  }
  toLogIn();
};

const attentionWords: Record<KeyAttention, string> = {
  "second-key": "add a second key",
  "no-device-key": "no key on this device",
};

const Navbar: FC = () => {
  const pathName = useLocation({ select: (location) => decodeURIComponent(location.pathname) });
  const navigate = useNavigate();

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
