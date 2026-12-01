import Conversion from '@/components/private/Conversion';
import SendCalendar from '@/components/private/SendCalendar';
import SendProgress from '@/components/private/SendProgress';

// Dashboard (29/11, d'après son croquis) : la conversion par école et le calendrier des e-mails réunis en un seul bloc à
// onglets, « Conversion », « E-mails » et, depuis le 01/12, « Avancement » (part des élèves de chaque école déjà
// contactés). Tous sont dessinés d'un coup et basculent instantanément (boutons radio cachés + CSS) ; ConversionView garde
// l'onglet dans l'adresse (?onglet=). Sans choix : « E-mails » quand on navigue dans le calendrier (?mois=, ?jour=),
// « Conversion » sinon.
type Params = Record<string, string | string[] | undefined>;

export default function ConversionEmails({ params }: { params: Params }) {
  const asked = String(params.onglet ?? '');
  const tab = asked === 'avancement' ? 'avancement'
    : asked === 'emails' || (asked !== 'conversion' && Boolean(params.mois || params.jour)) ? 'emails' : 'conversion';
  return (
    <div className="ce">
      <input type="radio" name="ce-tab" value="conversion" id="ce-tab-conv" className="ce-radio" defaultChecked={tab === 'conversion'} autoComplete="off" />
      <input type="radio" name="ce-tab" value="emails" id="ce-tab-mails" className="ce-radio" defaultChecked={tab === 'emails'} autoComplete="off" />
      <input type="radio" name="ce-tab" value="avancement" id="ce-tab-prog" className="ce-radio" defaultChecked={tab === 'avancement'} autoComplete="off" />
      <div className="ce-tabs" role="tablist" aria-label="Conversion, e-mails et avancement">
        <label htmlFor="ce-tab-conv" role="tab">Conversion</label>
        <label htmlFor="ce-tab-mails" role="tab">E-mails</label>
        <label htmlFor="ce-tab-prog" role="tab">Avancement</label>
      </div>
      <div className="ce-panel ce-panel-conv"><Conversion params={params} /></div>
      <div className="ce-panel ce-panel-mails"><SendCalendar params={params} /></div>
      <div className="ce-panel ce-panel-prog"><SendProgress /></div>
    </div>
  );
}
