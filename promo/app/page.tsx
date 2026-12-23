import Badges from './Badges';
import badges from './badges.json';
import { EarlyAccessForm } from './EarlyAccess';
import { Footer, Header } from './Frame';
import Stage from './Stage';

/* eslint-disable @next/next/no-img-element */
/** A real app screen (scripts/capture.mjs, made-up data). */
const Screen = ({ name, alt }: { name: string; alt: string }) => <img className="screen" src={`/app/${name}.webp`} alt={alt} width={780} height={1688} loading="lazy" />;

const questions = [
  ['What does it cost?', 'Nothing. PhysiqueQuest is free to use, including during early access.'],
  ['Which phones does it run on?', 'Android phones. There is no iPhone app yet.'],
  ['Is it on Google Play?', 'Not yet. Early access is by invitation, and the email explains how to get started.'],
  ['When will I be invited?', 'We open spots in small groups, so we cannot promise a date. Only invited emails can create an account for now.'],
  ['How exact are the food numbers?', 'They are estimates. The app shows how sure it is about each food, and you can correct the weight or the food before you save.'],
  ['Can I train without a connection?', 'Yes. Your workout is kept on the phone and sent when you are back online.'],
];

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Stage />

        <section className="train" id="app">
          <div className="words">
            <h2>You lift. It&nbsp;remembers.</h2>
            <p>Open the app and today&apos;s session is waiting. Log a set with one tap and see what you did last time. Unsure of a lift? Its demo and form cues are right there.</p>
            <p>Stuck on a weight? Ask Phiq, the AI coach inside the app. It answers in plain words and can use your saved records if you let it.</p>
          </div>
          <div className="screens">
            <Screen name="plan" alt="Coach screen: an upper body session of 45 minutes, 5 exercises and 14 sets" />
            <Screen name="workout" alt="Workout screen: two bench press sets logged at 40 kg of plates for 8 reps, a third suggested" />
            <Screen name="phiq" alt="Chat with Phiq: advice to add one rep per set before adding weight" />
          </div>
        </section>

        <section className="eat">
          <div className="screens">
            <Screen name="scan" alt="A photo of fried chicken, rice and egg with each food estimated, ready to correct" />
            <Screen name="nutrition" alt="Nutrition screen: 1,160 of 2,300 kcal, with protein, carbs and fats" />
          </div>
          <div className="words">
            <h2>Lunch is a photo, not a spreadsheet.</h2>
            <p>The app estimates each food on the plate. Fix a weight, swap a food or leave one out. Nothing counts toward your day until you save it.</p>
            <figure className="lock">
              <img src="/app/lock-card.webp" alt="Lock screen card: 1,160 of 2,300 kcal, protein 66 g, carbs 138 g, fats 34 g" width={996} height={190} loading="lazy" />
              <figcaption>Allow it once, and today&apos;s numbers stay on your lock screen.</figcaption>
            </figure>
          </div>
        </section>

        <section className="earn" id="badges">
          <div className="words">
            <h2>{badges.length} badges. All&nbsp;of&nbsp;them earned.</h2>
            <p>For early mornings, heavy sets, full weeks and coming back after a break. Pick one to see what it takes.</p>
          </div>
          <Badges />
        </section>

        <section className="ask-first" id="questions">
          <h2>Before you sign up</h2>
          <div>{questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div>
        </section>

        <section className="last" id="early-access">
          <EarlyAccessForm />
          <img className="plate" src="/bar/plate.webp" alt="" width={1200} height={1200} loading="lazy" />
        </section>
      </main>
      <Footer />
    </>
  );
}
