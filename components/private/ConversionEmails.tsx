import Conversion from '@/components/private/Conversion';
import SendCalendar from '@/components/private/SendCalendar';

// Dashboard (29/11, d'après son croquis) : la conversion par école et le calendrier des e-mails réunis en un seul bloc à
// deux onglets, « Conversion » et « E-mails ». Les deux sont dessinés d'un coup et basculent instantanément (boutons radio
// cachés + CSS) ; ConversionView garde l'onglet dans l'adresse (?onglet=). Sans choix : « E-mails » quand on navigue dans
// le calendrier (?mois=, ?jour=), « Conversion » sinon.
type Params = Record<string, string | string[] | undefined>;

export default function ConversionEmails({ params }: { params: Params }) {
  const asked = String(params.onglet ?? '');
  const emails = asked === 'emails' || (asked !== 'conversion' && Boolean(params.mois || params.jour));
  return (
    <div className="ce">
      <input type="radio" name="ce-tab" value="conversion" id="ce-tab-conv" className="ce-radio" defaultChecked={!emails} autoComplete="off" />
      <input type="radio" name="ce-tab" value="emails" id="ce-tab-mails" className="ce-radio" defaultChecked={emails} autoComplete="off" />
      <div className="ce-tabs" role="tablist" aria-label="Conversion et e-mails">
        <label htmlFor="ce-tab-conv" role="tab">Conversion</label>
        <label htmlFor="ce-tab-mails" role="tab">E-mails</label>
      </div>
      <div className="ce-panel ce-panel-conv"><Conversion params={params} /></div>
      <div className="ce-panel ce-panel-mails"><SendCalendar params={params} /></div>
    </div>
  );
}
