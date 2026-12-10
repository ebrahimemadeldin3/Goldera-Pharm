import { NextRequest, NextResponse } from "next/server";

// Server components cannot delete cookies, so session-ending API failures
// redirect here: clear the token and go back to the login page.
export function GET(req: NextRequest) {
  const response = NextResponse.redirect(new URL("/", req.url));
  response.cookies.delete("token");
  return response;
}
