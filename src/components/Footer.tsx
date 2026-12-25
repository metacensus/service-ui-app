import { Footer as PackageFooter, type NavLink } from "@metacensus/library-ui";
import type { ReactNode } from "react";
import { publicUrl } from "@/lib/publicUrl";
import { Link } from "@tanstack/react-router";

const FooterColumn = ({ title, links }: { title: string; links: NavLink[] }) => (
  <div>
    <h2 className="mb-4 font-medium">{title}</h2>
    <ul className="space-y-4">
      {links.map((link) => (
        <li key={link.href}>
          <Link to={link.href} className="hover:underline">
            {link.label}
          </Link>
        </li>
      ))}
    </ul>
  </div>
);

const Footer = ({ children }: { children?: ReactNode }) => (
  <PackageFooter
    homeHref={publicUrl("/")}
    tagline={<>&copy; 2023-{new Date().getFullYear()} MetaCensus. All rights reserved.</>}
  >
    <FooterColumn
      title="General"
      links={[
        { href: publicUrl("/"), label: "Home" },
        { href: publicUrl("/stewards"), label: "About" },
      ]}
    />
    {children}
  </PackageFooter>
);

export { Footer, FooterColumn };
