import { Header, Menu, Nav } from "@metacensus/library-ui";
import { FC } from "react";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/hooks/use-toast";
import { useSelf } from "@/hooks/useGetUserId";
import { apiClient } from "@/lib/apiClient";
import { del } from "@/lib/indexdb";
import { usePathname, useRouter } from "@/lib/next-navigation-compat";
import queryClient from "@/lib/queryClient";
import { publicUrl } from "@/lib/publicUrl";
import { useRouterLink } from "@/lib/routerLink";
import { LOGIN_PATH } from "@/lib/session";

export const APP_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/topics", label: "Topics" },
  { href: "/contributors", label: "Contributors" },
];

// Only a logout the server heard clears local state; a refused one offers a retry.
export const logOut = async (toLogIn: () => void): Promise<void> => {
  try {
    await apiClient.logout();
  } catch (error) {
    console.error(error);
    toast({
      variant: "destructive",
      title: "Failed to log out.",
      description:
        error instanceof Error
          ? error.message
          : "There was a problem with your request.",
      action: (
        <ToastAction altText="Try again" onClick={() => void logOut(toLogIn)}>
          Try again
        </ToastAction>
      ),
    });
    return;
  }
  queryClient.clear();
  await del("recentlyViewedTopics");
  toLogIn();
};

const Navbar: FC = () => {
  const pathName = usePathname();
  const router = useRouter();

  const routerLink = useRouterLink();
  const userName = useSelf().data?.name;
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
          trigger={userName ?? "Account"}
          align="end"
          items={[{ id: "log-out", label: "Log out" }]}
          onAction={() => void logOut(() => router.push(LOGIN_PATH))}
        />
      }
    />
  );
};

export default Navbar;
