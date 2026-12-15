import { PolicyPage, policyMetadata } from "@/components/policy-page";

export const generateMetadata = () => policyMetadata("copyright");

export default function Page() {
  return <PolicyPage policy="copyright" />;
}
