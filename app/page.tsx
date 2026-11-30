import Intro from "@/components/intro/Intro";
import Portfolio from "@/components/Portfolio";
import { site } from "@/content/site";

export default function Home() {
  return (
    <>
      <Intro name={site.name} tagline={site.tagline} />
      <Portfolio />
    </>
  );
}
