send_bet <- function(bet,subject_){
require(RDCOMClient)
  require(keyring)
body_ <- "Apuesta: \n"
for (i in bet){
  body_ <- paste(body_, i, sep = "\n")
}

## init com api
OutApp <- COMCreate("Outlook.Application")
## create an email 
outMail = OutApp$CreateItem(0)
## configure  email parameter 
outMail[["To"]] = keyring::key_get("loterias:GoogleAuthConfigure", "Email")
outMail[["subject"]] = subject_
outMail[["body"]] = body_
# outMail[["SentOnBehalfOfName"]] = from_
## send it                     
tryCatch({
  outMail$Send()
  return(0)
  }
,error = function(e) 
{
  print(paste("Error: ",e))
  return(1)
}
)
} 

send_bet_gmail <- function(bet,subject,p_path)
{
  require(gmailr)
  require(dplyr)
  require(keyring)
  tryCatch({
  body_ <- "Apuesta: \n"
  for (i in bet){
    body_ <- paste(body_, i, sep = "\n")
  }
  gm_auth_configure(path = p_path)
  my_email_message <-gm_mime() %>%
    gm_to(keyring::key_get("loterias:GoogleAuthConfigure", "Email")) %>%
    gm_from(keyring::key_get("loterias:GoogleAuthConfigure", "EmailFrom")) %>%
    gm_subject(subject) %>%
    gm_text_body(body_)
  
    gm_send_message(my_email_message)
    return(0)
  }
  ,error = function(e) 
  {
    print(paste("Error: ",e))
    return(1)
  }
  )
}





