/**
 * Google Tag Manager es opcional: solo se carga si el despliegue define NEXT_PUBLIC_GTM_ID.
 * El POS local (escritorio o servidor en la red del comercio) no lo define, así que no hace
 * peticiones a terceros. Un identificador mal formado se ignora: nunca se interpola texto arbitrario
 * en el script.
 */
const GTM_ID = /^GTM-[A-Z0-9]{4,12}$/

export const gtmContainerId = (value: string | undefined | null): string | null => {
  const id = (value ?? '').trim()
  return GTM_ID.test(id) ? id : null
}

export const gtmBootScript = (id: string): string => `
(function(w,d,s,l,i){
  w[l]=w[l]||[];
  w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});
  var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';
  j.async=true;
  j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;
  f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer',${JSON.stringify(id)});
`
