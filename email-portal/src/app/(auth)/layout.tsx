import Image from "next/image";

/**
 * Sign-in screens (PRD §4.2 Login): Arkhya Tech logo and illustration on the left, the form on the right.
 * On phones only the logo and the form show. Used by sign-in, sign-in code, forgot and set password.
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh bg-white text-[#15171c] lg:grid-cols-2">
      <aside className="hidden flex-col gap-4 bg-[var(--sign-in-art-bg)] px-14 py-11 lg:flex">
        <Image
          src="/arkhya-logo.png"
          alt="Arkhya Tech — Engineering & Talent, Together."
          width={290}
          height={112}
          priority
        />
        <Image
          src="/sign-in-art.svg"
          alt=""
          width={640}
          height={520}
          unoptimized
          className="m-auto h-auto w-full max-w-[620px]"
        />
      </aside>
      <main className="flex items-start justify-center px-4 py-8 lg:items-center lg:px-7 lg:py-10">
        <div className="flex w-full max-w-[440px] flex-col gap-5">
          <Image
            src="/arkhya-logo.png"
            alt="Arkhya Tech — Engineering & Talent, Together."
            width={200}
            height={78}
            priority
            className="lg:hidden"
          />
          {children}
        </div>
      </main>
    </div>
  );
}
