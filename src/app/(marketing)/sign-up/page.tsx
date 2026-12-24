import { apiClient, rateLimitMessage } from "@/lib/apiClient";
import { type CreatedPasskey, PasskeyError, passkeyReasons, registerPasskey, storePasskey } from "@/lib/passkey";
import queryClient from "@/lib/queryClient";
import { badgesOf } from "@/components/shared/SignedWrite";
import { routes } from "@/lib/routes";
import { LOGIN_PATH } from "@/lib/session";
import { ApiError, encodeBase64 } from "@metacensus/library-api";
import {
  Button,
  Field,
  Input,
  Label,
  Select,
  StatusLine,
} from "@metacensus/library-ui";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useLoaderData } from "@tanstack/react-router";
import { useRouter } from "@/lib/next-navigation-compat";
import { useRef, useState } from "react";
import { SubmitHandler, useForm } from "react-hook-form";
import { z } from "zod";
import { countryOptions, isCountryCode } from "@/lib/countries";
import { AuthShell, authLink, fieldError } from "../AuthShell";

/** Names a missing field, leaving zod's own message for any other invalid input. */
const required = (message: string) => ({
  error: (issue: { input: unknown }) => (issue.input === undefined ? message : undefined),
});

export const SignUpFormSchema = z.object({
  name: z.string(required("Name is required")).min(2, { error: "Name is too short" }),
  email: z.string(required("Email is required")).email({ error: "Invalid email" }),
  // The ISO 3166-1 alpha-2 code, not the name — see `@/lib/countries`.
  country: z
    .string(required("Country is required"))
    .refine(isCountryCode, { error: "Country is required" }),
});

type SignUpFormInputs = z.infer<typeof SignUpFormSchema>;

// Built once at module load: the list is 250 entries and does not vary.
const countryList = countryOptions();

/**
 * The first submit registers a passkey and every resubmit signs with it. It
 * replaces the device's stored passkey only once the account is created, so a
 * rejected sign-up leaves the device signing for whichever account it did.
 */
export async function submitSignUp(
  pending: { current?: CreatedPasskey },
  { name, email, country }: SignUpFormInputs
): Promise<void> {
  pending.current ??= await registerPasskey({ name, email });
  const { userHandle, ...passkey } = pending.current;
  // The pinned contract still types `password` as required; the request omits it
  // until library-api#346 reserves it and the pin moves past it.
  const request = {
    content: { name, email, country },
    credentialId: encodeBase64(new Uint8Array(passkey.credentialId), true),
    userHandle: encodeBase64(userHandle, true),
  } as Parameters<typeof apiClient.signUp>[0];
  await apiClient.signUp(request, passkey);
  await storePasskey(passkey);
}

export function signUpNotice(error: unknown): { text: string; isError: boolean; logIn?: boolean } {
  if (error instanceof PasskeyError) {
    return { text: passkeyReasons[error.reason], isError: error.reason !== "cancelled" };
  }
  const limited = rateLimitMessage(error, "sign up");
  if (limited) return { text: limited, isError: true };
  if (error instanceof ApiError && error.status === 409) {
    return { text: "An account with this email already exists.", isError: true, logIn: true };
  }
  if (error instanceof ApiError) {
    return { text: "We couldn't create your account. Check your details and try again.", isError: true };
  }
  return {
    text: error instanceof Error ? error.message : "There was a problem with your request.",
    isError: true,
  };
}

export default function SignUp() {
  const router = useRouter();
  const passkey = useLoaderData({ from: "/sign-up" });
  const pending = useRef<CreatedPasskey>(undefined);
  const [notice, setNotice] = useState<ReturnType<typeof signUpNotice>>();

  const form = useForm<SignUpFormInputs>({
    resolver: zodResolver(SignUpFormSchema),
    defaultValues: {
      name: "",
      email: "",
      country: "",
    },
  });

  const {
    formState: { errors, isSubmitting },
  } = form;

  const onSubmit: SubmitHandler<SignUpFormInputs> = async (data) => {
    setNotice(undefined);
    try {
      await submitSignUp(pending, data);
    } catch (error) {
      setNotice(signUpNotice(error));
      return;
    }
    queryClient.clear();
    router.push(`${routes.app.account}#keys`);
  };

  return (
    <AuthShell title="Get started.">
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-5">
        <Field error={fieldError(errors.name)}>
          <Label>Name</Label>
          <Input
            type="text"
            autoComplete="name"
            placeholder="Jane Smith"
            {...form.register("name", { required: true })}
          />
        </Field>

        <Field error={fieldError(errors.email)}>
          <Label>Email</Label>
          <Input
            type="email"
            autoComplete="email"
            placeholder="you@organization.org"
            {...form.register("email", { required: true })}
          />
          {passkey && (
            <p className="text-sm" role="status">
              This device already has a passkey, and registering replaces it. If you have an account,{" "}
              <Link to={LOGIN_PATH} className={authLink}>
                log in
              </Link>{" "}
              instead.
            </p>
          )}
        </Field>

        <Field error={fieldError(errors.country)}>
          <Label>Country</Label>
          <Select
            autoComplete="country"
            className="h-[42px]"
            {...form.register("country", { required: true })}
          >
            <option value="">Select a country</option>
            {countryList.map((country) => (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            ))}
          </Select>
        </Field>

        <p className="text-sm">
          Registering asks your device twice: once to create the passkey, then once to sign with it.
        </p>

        {/* Creating the passkey signs nothing; the sign-up it then signs is the one signature, and a resubmit signs it again. */}
        <Button type="submit" disabled={isSubmitting} badges={badgesOf(1)}>
          Register
        </Button>

        <StatusLine
          state={isSubmitting ? "busy" : notice?.isError ? "failed" : "idle"}
          fix={
            notice?.logIn && (
              <Link to={LOGIN_PATH} className={authLink}>
                Log in
              </Link>
            )
          }
        >
          {isSubmitting ? "Registering…" : notice?.text}
        </StatusLine>
      </form>
    </AuthShell>
  );
}
