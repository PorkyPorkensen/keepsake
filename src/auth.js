export const cognitoDomain = 'https://us-east-1kibolimm1.auth.us-east-1.amazoncognito.com'

export const cognitoAuthConfig = {
  authority: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_KiBoLIMM1',
  client_id: '3oei5n5ppct6dpb1rr818o00dh',
  redirect_uri: `${window.location.origin}/`,
  response_type: 'code',
  scope: 'openid email',
  onSigninCallback: () => {
    window.history.replaceState({}, document.title, window.location.pathname)
  },
}

export function getSignOutUrl() {
  const url = new URL('/logout', cognitoDomain)
  url.searchParams.set('client_id', cognitoAuthConfig.client_id)
  url.searchParams.set('logout_uri', cognitoAuthConfig.redirect_uri)
  return url.toString()
}
