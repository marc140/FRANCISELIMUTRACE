import { useEffect, useState } from 'react'
import { HashRouter, Link, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Activity, Award, BadgeCheck, BarChart3, BookOpen, Building2,
  ChevronRight, Download, Eye, FileCheck2, Fingerprint,
  GraduationCap, Landmark, LayoutDashboard, LockKeyhole, LogOut, Menu,
  MessageCircle, Search, Settings, ShieldCheck, TrendingUp, Upload, UserCheck,
  UserRound, Users, WalletCards, X
} from 'lucide-react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts'
import { QRCodeSVG } from 'qrcode.react'
import { counties as kenyaCounties, getConstituencies, getWards } from '../shared/kenya-geo.js'
import { isMinorOnDate, registrationSchemas } from '../shared/registration-validation.js'
import { useAuth } from './context/AuthContext.jsx'
import { authApi } from './services/api.js'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import './App.css'

const journey = [
  ['ECDE', 'Early Childhood'],
  ['Primary', 'Primary Education'],
  ['Secondary', 'Secondary Education'],
  ['College', 'Technical College'],
  ['University', 'University'],
]

const navItems = {
  student: [['overview','Overview',LayoutDashboard],['profile','My Profile',UserRound],['identity','My Digital Identity',Fingerprint],['journey','Academic Journey',GraduationCap],['records','Academic Records',BookOpen],['certificates','Certificates',Award],['wallet','Digital Wallet',WalletCards],['requests','Verification Requests',BadgeCheck],['settings','Settings',Settings]],
  institution: [['overview','Overview',LayoutDashboard],['profile','Institution Profile',Building2],['register','Student Registration',UserCheck],['students','Student Directory',Users],['records','Academic Records',BookOpen],['certificates','Certificate Management',Award],['transfers','Student Transfers',TrendingUp],['requests','Verification Requests',BadgeCheck],['reports','Reports',BarChart3],['settings','Settings',Settings]],
  teacher: [['overview','Overview',LayoutDashboard],['records','Academic Records',BookOpen]],
  employer: [['overview','Overview',LayoutDashboard],['verify','Verify Credentials',ShieldCheck],['history','Verification History',FileCheck2],['pending','Pending Requests',Activity],['reports','Reports',BarChart3],['profile','Organization Profile',Building2],['settings','Settings',Settings]],
  admin: [['overview','Overview',LayoutDashboard],['learners','Learner Management',Users],['institutions','Institution Management',Landmark],['identity','Identity Management',Fingerprint],['records','Academic Records',BookOpen],['credentials','Credential Management',Award],['ghost','Ghost Learner Detection',UserCheck],['monitor','Verification Monitoring',Eye],['reports','System Reports',BarChart3],['audit','Audit Logs',LockKeyhole],['settings','Settings',Settings]],
}

const studentRows = [
  { name:'Amina Njeri', id:'NEIN-KE-240184', level:'Secondary', institution:'Nairobi High School', status:'Verified', grade:'A-' },
  { name:'Daniel Otieno', id:'NEIN-KE-240192', level:'University', institution:'Kenya Technical University', status:'Verified', grade:'B+' },
  { name:'Faith Kamau', id:'NEIN-KE-240205', level:'Primary', institution:'Green Valley Academy', status:'Pending', grade:'A' },
  { name:'Kevin Mwangi', id:'NEIN-KE-240217', level:'College', institution:'Coast Technical College', status:'Verified', grade:'B' },
]

function Logo({ light=false }) {
  return <Link className={`logo ${light ? 'logo-light':''}`} to="/">
    <span className="logo-mark"><GraduationCap size={24}/><span className="logo-node"/></span>
    <span><strong>ELIMU</strong><b>TRACE</b></span>
  </Link>
}

function PublicLayout({ children }) {
  const [open,setOpen] = useState(false)
  return <><header className="topbar">
    <Logo/>
    <nav className={open ? 'nav open':'nav'}>
      <Link to="/">Home</Link><a href="/#about">About</a><a href="/#how">How It Works</a><a href="/#features">Features</a><a href="/#contact">Contact</a>
      <Link className="btn btn-outline" to="/login">Login</Link>
      <Link className="btn btn-primary" to="/register">Get Started</Link>
    </nav>
    <button className="menu-btn" onClick={()=>setOpen(!open)} aria-label="Toggle menu">{open?<X/>:<Menu/>}</button>
  </header>{children}</>
}

function Home() {
  const navigate = useNavigate()
  const stats = [['25,000+','Registered Learners'],['350+','Educational Institutions'],['18,000+','Verified Credentials'],['98%','Verification Accuracy']]
  const features = [
    [Fingerprint,'Unique NEIN','A lifelong national education identity for every learner.'],
    [UserRound,'Student Digital Identity','Secure, portable identity across all education levels.'],
    [TrendingUp,'Academic Progress Tracking','A continuous record from ECDE through university.'],
    [ShieldCheck,'Blockchain Security','Tamper-evident credential verification.'],
    [Award,'Certificate Verification','Instant confirmation of academic qualifications.'],
    [Building2,'Employer Portal','Fast and reliable applicant credential checks.'],
    [UserCheck,'Ghost Learner Detection','Spot duplicate or conflicting learner records.'],
    [WalletCards,'Digital Academic Wallet','All credentials accessible in one secure place.'],
  ]
  return <PublicLayout><main>
    <section className="hero-section">
      <div className="hero-copy">
        <span className="eyebrow"><BadgeCheck size={16}/> NATIONAL DIGITAL EDUCATION IDENTITY</span>
        <h1>Transforming Education Through <em>Digital Identity.</em></h1>
        <p>One learner. One identity. A lifetime of verified academic records. ELIMU TRACE connects every stage of education through secure digital credentials.</p>
        <div className="hero-actions">
          <button className="btn btn-primary" onClick={()=>navigate('/login')}>Explore Platform <ChevronRight size={18}/></button>
          <button className="btn btn-white" onClick={()=>navigate('/verify')}>Verify Credentials</button>
        </div>
      </div>
      <div className="hero-art">
        <div className="orbit orbit-one"/>
        <div className="orbit orbit-two"/>
        <div className="identity-card">
          <div className="identity-head"><Logo/><span className="verified-pill"><BadgeCheck size={13}/> VERIFIED</span></div>
          <div className="identity-person"><div className="avatar">AN</div><div><b>Amina Njeri</b><span>NEIN-KE-240184</span></div></div>
          <div className="mini-journey">{journey.map(([n])=> <span key={n}>{n[0]}</span>)}</div>
          <QRCodeSVG value="ELIMU-TRACE:NEIN-KE-240184" size={68}/>
        </div>
      </div>
    </section>
    <section className="stats"><div className="demo-label">Sample demonstration figures</div>{stats.map(([n,l])=><div className="stat" key={l}><strong>{n}</strong><span>{l}</span></div>)}</section>
    <section className="section" id="about">
      <div className="section-heading"><span>THE CHALLENGE</span><h2>Education records are fragmented and difficult to trust.</h2></div>
      <div className="two-col">
        <div className="problem-card"><h3>Why the system needs to change</h3>{['Ghost learners','Duplicate student records','Academic certificate forgery','Difficulty verifying qualifications','Disconnected education records'].map(x=> <div className="check-row warning" key={x}><X size={16}/>{x}</div>)}</div>
        <div className="solution-card"><h3>One trusted academic identity</h3>{['Digital identity','Academic progression tracking','Tamper-evident credential verification','Instant employer verification'].map(x=> <div className="check-row" key={x}><BadgeCheck size={16}/>{x}</div>)}</div>
      </div>
    </section>
    <section className="section soft" id="how"><div className="section-heading centered"><span>HOW IT WORKS</span><h2>One simple, connected process</h2></div>
      <div className="steps">{[['01','Student Enrollment','Learners are registered by an approved institution.'],['02','Digital Identity','A unique NEIN is generated for lifelong use.'],['03','Progress Tracking','Academic achievements follow the learner.'],['04','Verification','Employers verify credentials instantly.']].map(([n,t,d])=><div className="step" key={n}><b>{n}</b><h3>{t}</h3><p>{d}</p></div>)}</div>
      <div className="journey-strip"><span>EDUCATIONAL JOURNEY</span>{journey.map(([n,d],i)=><div key={n}><div className="journey-dot">{i+1}</div><b>{n}</b><small>{d}</small></div>)}</div>
    </section>
    <section className="section" id="features"><div className="section-heading centered"><span>PLATFORM FEATURES</span><h2>Built for every education stakeholder</h2></div>
      <div className="feature-grid">{features.map(([Icon,t,d])=><article className="feature" key={t}><div className="feature-icon"><Icon size={22}/></div><h3>{t}</h3><p>{d}</p></article>)}</div>
    </section>
    <section className="cta" id="contact"><div><span>READY TO BUILD TRUST?</span><h2>Your Academic Journey Deserves a Secure Digital Identity.</h2></div><button className="btn btn-gold" onClick={()=>navigate('/register')}>Get Started Today</button></section>
    <Footer/>
  </main></PublicLayout>
}

function Footer() {
  return <footer className="footer"><div><Logo light/><p>A secure lifetime academic identity platform for learners, institutions and employers.</p></div>
    <div><h4>Quick Links</h4><Link to="/">Home</Link><a href="/#about">About</a><a href="/#how">How It Works</a></div>
    <div><h4>Services</h4><Link to="/verify">Credential Verification</Link><Link to="/login">Institution Portal</Link><Link to="/login">Employer Portal</Link></div>
    <div><h4>Contact</h4><p>hello@elimutrace.demo</p><p>+254 738 313 638</p><p>Nairobi, Kenya</p></div>
  </footer>
}

function Login() {
  const [role,setRole] = useState('student')
  const [show,setShow] = useState(false)
  const [error,setError] = useState('')
  const [loading,setLoading] = useState(false)
  const navigate = useNavigate()
  const { login } = useAuth()
  async function submit(e){
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    const identifier=String(data.get('identifier')||'').trim()
    const password=String(data.get('password')||'')
    if(!identifier||!password){setError('Please complete both login fields.');return}
    setLoading(true); setError('')
    try {
      const user=await login(identifier,password,Boolean(data.get('rememberMe')),role.toUpperCase())
      const redirect={STUDENT:'/student',INSTITUTION:'/institution',TEACHER:'/teacher',EMPLOYER:'/employer',ADMIN:'/admin'}
      if(!redirect[user.role]) throw new Error('This account role does not have a dashboard yet.')
      navigate(redirect[user.role])
    } catch (err) {
      setError(err.message || 'Login failed. Check your credentials or confirm the backend is running.')
    } finally { setLoading(false) }
  }
  return <div className="auth-page"><div className="auth-brand"><Logo light/><div><span>SECURE ACCESS</span><h1>Your academic identity, in trusted hands.</h1><p>Sign in with the credentials registered to your ELIMU TRACE account.</p></div></div>
    <div className="auth-form-wrap"><form className="auth-form" onSubmit={submit}><h2>Welcome back</h2><p>Sign in to continue</p>
      <label>Account role</label><div className="role-grid">{['student','institution','teacher','employer','admin'].map(r=><button type="button" className={role===r?'active':''} onClick={()=>setRole(r)} key={r}>{r[0].toUpperCase()+r.slice(1)}</button>)}</div>
      <label>Email or NEIN</label><input name="identifier" autoComplete="username" required placeholder="name@example.com or NEIN" /><label>Password</label><div className="password"><input name="password" type={show?'text':'password'} autoComplete="current-password" required placeholder="Enter your password"/><button type="button" onClick={()=>setShow(!show)} aria-label={show?'Hide password':'Show password'}><Eye size={17}/></button></div>
      <div className="form-options"><label><input name="rememberMe" type="checkbox"/> Remember me</label><Link to="/forgot-password">Forgot password?</Link></div>
      {error&&<div className="form-error">{error}</div>}<button className="btn btn-primary full" type="submit" disabled={loading}>{loading?'Signing in...':'Login'} <ChevronRight size={18}/></button>
      <small>New to ELIMU TRACE? <Link to="/register">Create an account</Link></small>
    </form></div></div>
}

function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await authApi.forgotPassword(email)
      setSent(true)
    } catch (err) {
      setError(err.message || 'Password reset could not be started.')
    } finally {
      setLoading(false)
    }
  }

  return <div className="auth-page"><div className="auth-brand"><Logo light/><div><span>ACCOUNT RECOVERY</span><h1>Get back to your academic identity.</h1><p>We will send a secure, time-limited password reset link to your account email.</p></div></div>
    <div className="auth-form-wrap"><form className="auth-form" onSubmit={submit}><h2>Reset your password</h2><p>Enter the email address linked to your account.</p>
      {sent ? <div className="success-box">If the account exists, password reset instructions will be sent.</div> : <>
        <label>Email address</label><input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/>
        {error&&<div className="form-error" role="alert">{error}</div>}
        <button className="btn btn-primary full" type="submit" disabled={loading}>{loading?'Sending...':'Send reset link'}</button>
      </>}
      <small><Link to="/login">Return to login</Link></small>
    </form></div></div>
}

function ResetPassword() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(false)
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const password = String(data.get('password') || '')
    if (password !== data.get('confirmPassword')) {
      setError('Passwords do not match.')
      return
    }
    setError('')
    setLoading(true)
    try {
      await authApi.resetPassword(token, password)
      setComplete(true)
    } catch (err) {
      setError(err.message || 'Password could not be reset.')
    } finally {
      setLoading(false)
    }
  }

  return <div className="auth-page"><div className="auth-brand"><Logo light/><div><span>SECURE ACCOUNT</span><h1>Choose a new password.</h1><p>Your reset link expires 30 minutes after it is issued.</p></div></div>
    <div className="auth-form-wrap"><form className="auth-form" onSubmit={submit}><h2>Set a new password</h2><p>Use at least 8 characters.</p>
      {complete ? <div className="success-box">Password reset successfully. <Link to="/login">Sign in</Link></div> : <>
        {!token&&<div className="form-error" role="alert">This reset link is missing its token. Request a new link.</div>}
        <label>New password</label><input name="password" type="password" autoComplete="new-password" minLength={8} required disabled={!token}/>
        <label>Confirm new password</label><input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required disabled={!token}/>
        {error&&<div className="form-error" role="alert">{error}</div>}
        <button className="btn btn-primary full" type="submit" disabled={loading||!token}>{loading?'Updating...':'Update password'}</button>
      </>}
      {!complete&&<small><Link to="/forgot-password">Request another reset link</Link></small>}
    </form></div></div>
}

function KenyaLocationFields({ location, setLocation, localityRequired=false }) {
    const countyCode = Number(location.countyCode)
    const constituencyOptions = countyCode ? getConstituencies(countyCode) : []
    const wardOptions = location.constituencyCode ? getWards(Number(location.constituencyCode)) : []

    return <>
      <div><label>Country</label><input value="Kenya" readOnly aria-readonly="true"/></div>
      <div><label>County</label><select name="countyCode" required value={location.countyCode} onChange={event=>setLocation({countyCode:event.target.value,constituencyCode:'',wardCode:'',locality:location.locality})}>
        <option value="">Select county</option>{kenyaCounties.map(county=><option value={county.code} key={county.code}>{county.name}</option>)}
      </select></div>
      <div><label>Sub-county</label><select name="constituencyCode" required disabled={!location.countyCode} value={location.constituencyCode} onChange={event=>setLocation({...location,constituencyCode:event.target.value,wardCode:''})}>
        <option value="">{location.countyCode?'Select sub-county':'Select a county first'}</option>{constituencyOptions.map(constituency=><option value={constituency.code} key={constituency.code}>{constituency.name}</option>)}
      </select></div>
      <div><label>Ward</label><select name="wardCode" required disabled={!location.constituencyCode} value={location.wardCode} onChange={event=>setLocation({...location,wardCode:event.target.value})}>
        <option value="">{location.constituencyCode?'Select ward':'Select a sub-county first'}</option>{wardOptions.map(ward=><option value={ward.code} key={ward.code}>{ward.name}</option>)}
      </select></div>
      <div><label>Village, estate or locality {localityRequired?'':'(optional)'}</label><input name="locality" maxLength={100} value={location.locality} onChange={event=>setLocation({...location,locality:event.target.value})} required={localityRequired} placeholder="e.g. estate or neighbourhood"/></div>
    </>
}

function Register() {
  const [tab,setTab]=useState('Students')
  const [sent,setSent]=useState(false)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  const [institutions,setInstitutions]=useState([])
    const [institutionsLoading,setInstitutionsLoading]=useState(false)
    const [institutionError,setInstitutionError]=useState('')
    const [location,setLocation]=useState({countyCode:'',constituencyCode:'',wardCode:'',locality:''})
    const [dateOfBirth,setDateOfBirth]=useState('')
    const today=new Date().toISOString().slice(0,10)

  useEffect(() => {
      if (!['Students','Teachers'].includes(tab)) return
    let active = true
      setInstitutionsLoading(true)
      setInstitutionError('')
    authApi.institutions()
      .then(data => { if (active) setInstitutions(data.institutions) })
        .catch(err => { if (active) setInstitutionError(err.message || 'Approved institutions could not be loaded.') })
        .finally(() => { if (active) setInstitutionsLoading(false) })
    return () => { active = false }
  }, [tab])

  async function submit(e){
    e.preventDefault()
      const formData=Object.fromEntries(new FormData(e.currentTarget).entries())
      const raw={
        ...formData,
        ...location,
        ...(tab==='Students'?{guardianConsent:Boolean(formData.guardianConsent)}:{}),
      }
    setError('')
      const validation=registrationSchemas[tab].safeParse(raw)
      if(!validation.success){
        setError(validation.error.issues[0]?.message||'Review the registration fields and try again.')
        return
      }
      const data=validation.data
    setLoading(true)
    try {
        if(tab==='Students') await authApi.registerStudent(data)
        if(tab==='Institutions') await authApi.registerInstitution(data)
        if(tab==='Employers') await authApi.registerEmployer(data)
        if(tab==='Teachers') await authApi.registerTeacher(data)
      setSent(true)
    } catch (err) { setError(err.message || 'Registration could not be completed.') }
    finally { setLoading(false) }
  }
  const studentFields=[
      ['fullName','Full name','text'],['nationalId','National ID (optional if birth certificate is provided)','text'],
      ['birthCertificateNo','Birth certificate number (optional if National ID is provided)','text'],
      ['dateOfBirth','Date of birth','date'],['email','Email address','email'],['phone','Kenyan phone number','tel'],
  ]
  const institutionFields=[
    ['institutionName','Institution name','text'],['registrationNo','Institution registration number','text'],
      ['address','Physical address','text'],['officialEmail','Official email','email'],
      ['phone','Kenyan phone number','tel'],['administratorName',"Administrator's full name",'text'],
  ]
  const employerFields=[
    ['organizationName','Organization name','text'],['registrationNo','Business registration number','text'],
      ['contactName',"Contact person's name",'text'],['officialEmail','Official email','email'],
      ['phone','Kenyan phone number','tel'],['address','Physical address','text'],
  ]
  const teacherFields=[
      ['fullName','Full name','text'],['email','Email address','email'],['phone','Kenyan phone number','tel'],
  ]
    const fields=tab==='Students'?studentFields:tab==='Institutions'?institutionFields:tab==='Employers'?employerFields:teacherFields
    const selectFields={
      currentLevel:['ECDE','Primary','Junior School','Senior School','TVET','College','University'],
      institutionCategory:['ECDE Centre','Primary School','Junior School','Senior School','TVET Institution','College','University'],
      institutionLevel:['ECDE Centre','Primary School','Junior School','Senior School','TVET Institution','College','University'],
      organizationType:['Private company','Public sector','Non-profit organization','Recruitment agency','Other'],
    }
    const isChild=tab==='Students'&&dateOfBirth&&isMinorOnDate(dateOfBirth)
  const tabs=['Students','Institutions','Teachers','Employers']
    return <div className="auth-page register-page"><div className="auth-brand"><Logo light/><div><span>JOIN THE NETWORK</span><h1>Create a secure education account.</h1><p>{tab==='Students'?'A NEIN is generated if one has not already been assigned.':tab==='Institutions'?'Institution accounts require national administrator approval.':tab==='Teachers'?'Teacher accounts require approval from the selected institution.':'Employer accounts require administrator approval.'}</p></div></div>
    <div className="auth-form-wrap"><form className="auth-form" onSubmit={submit}><h2>Create account</h2>
      <div className="tabs">{tabs.map(t=><button type="button" className={tab===t?'active':''} onClick={()=>{setTab(t);setSent(false);setError('')}} key={t}>{t}</button>)}</div>
      {sent?<div className="success-box"><BadgeCheck/> {tab==='Students'?'Student account created successfully.':tab==='Teachers'?'Teacher registration submitted for institution approval.':'Registration submitted for administrator approval.'}</div>:<>
          <div className="form-grid">
            {fields.map(([name,label,type])=><div key={name}><label>{label}</label><input name={name} type={type} required={!['nationalId','birthCertificateNo'].includes(name)} min={type==='date'?'1900-01-01':undefined} max={type==='date'?today:undefined} maxLength={type==='tel'?20:undefined} autoComplete={type==='email'?'email':type==='tel'?'tel':undefined} inputMode={type==='tel'?'tel':undefined} value={name==='dateOfBirth'?dateOfBirth:undefined} onChange={name==='dateOfBirth'?event=>setDateOfBirth(event.target.value):undefined} placeholder={label}/></div>)}
            {tab==='Students'&&<fieldset className="gender-field"><legend>Gender</legend><label><input name="gender" type="radio" value="Male" required/> Male</label><label><input name="gender" type="radio" value="Female" required/> Female</label></fieldset>}
            {tab==='Students'&&<div><label>Current education level</label><select name="currentLevel" required defaultValue=""><option value="" disabled>Select education level</option>{selectFields.currentLevel.map(item=><option key={item}>{item}</option>)}</select></div>}
            {tab==='Institutions'&&<div><label>Institution type</label><select name="institutionCategory" required defaultValue=""><option value="" disabled>Select institution type</option>{selectFields.institutionCategory.map(item=><option key={item}>{item}</option>)}</select></div>}
            {tab==='Institutions'&&<div><label>Education level</label><select name="institutionLevel" required defaultValue=""><option value="" disabled>Select education level</option>{selectFields.institutionLevel.map(item=><option key={item}>{item}</option>)}</select></div>}
            {tab==='Employers'&&<div><label>Organization type</label><select name="organizationType" required defaultValue=""><option value="" disabled>Select organization type</option>{selectFields.organizationType.map(item=><option key={item}>{item}</option>)}</select></div>}
            {(tab==='Students'||tab==='Teachers')&&<div><label>{tab==='Students'?'Current institution':'Approved institution'}</label><select name={tab==='Students'?'currentInstitutionId':'institutionId'} required defaultValue="" disabled={institutionsLoading}><option value="">{institutionsLoading?'Loading approved institutions...':'Select an approved institution'}</option>{institutions.map(institution=><option value={institution.id} key={institution.id}>{institution.name} — {institution.county}</option>)}</select>{institutionError&&<small className="form-hint">{institutionError}</small>}{!institutionsLoading&&!institutionError&&institutions.length===0&&<small className="form-hint">No approved institutions are currently available.</small>}</div>}
            <KenyaLocationFields location={location} setLocation={setLocation}/>
            {isChild&&<><div><label>Parent/guardian full name</label><input name="guardianName" required autoComplete="name"/></div><div><label>Parent/guardian email</label><input name="guardianEmail" type="email" required autoComplete="email"/></div><div><label>Parent/guardian Kenyan phone number</label><input name="guardianPhone" type="tel" required autoComplete="tel"/></div><label className="consent-option"><input name="guardianConsent" type="checkbox" required/><span>I am the parent or legal guardian and consent to this learner's registration.</span></label></>}
            <div><label>Password</label><input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} placeholder="At least 8 characters; avoid common passwords"/></div>
            <div><label>Confirm password</label><input name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={128}/></div>
        </div>
        {error&&<div className="form-error">{error}</div>}
        <button className="btn btn-primary full" type="submit" disabled={loading}>{loading?'Submitting...':'Create Account'}</button>
      </>}
    </form></div></div>
}

function DashboardLayout({ role }) {
  const [open,setOpen]=useState(false)
  const [active,setActive]=useState('overview')
  const navigate=useNavigate()
  const { logout }=useAuth()
  const title={student:'Student Workspace',institution:'Institution Portal',teacher:'Teacher Workspace',employer:'Employer Portal',admin:'System Administration'}[role]
  return <div className="dashboard"><aside className={open?'sidebar open':'sidebar'}><Logo light/><nav>{navItems[role].map(([key,label,Icon])=><button key={key} className={active===key?'active':''} onClick={()=>{setActive(key);setOpen(false)}}><Icon size={18}/><span>{label}</span></button>)}</nav><button className="logout" onClick={async()=>{try{await logout();navigate('/login')}catch(err){window.alert(err.message||'Logout could not be completed.')}}}><LogOut size={18}/>Logout</button></aside>
    {open&&<button className="sidebar-backdrop" onClick={()=>setOpen(false)} aria-label="Close menu"/>}
    <div className="dashboard-main"><header className="dashboard-top"><button className="mobile-menu" onClick={()=>setOpen(true)}><Menu/></button><div><span>{title}</span><small>Demonstration workspace</small></div><div className="top-actions"><button><MessageCircle size={18}/></button><div className="top-avatar">{role[0].toUpperCase()}</div></div></header>
      <DashboardContent role={role} active={active}/></div></div>
}

function DashboardContent({ role, active }) {
  if(role==='student') return <StudentDashboard active={active}/>
  if(role==='institution') return <InstitutionDashboard active={active}/>
  if(role==='teacher') return <TeacherDashboard active={active}/>
  if(role==='employer') return <EmployerDashboard active={active}/>
  return <AdminDashboard active={active}/>
}

function StatCards({ cards }) {
  return <div className="stat-cards">{cards.map(([label,value,Icon,color])=><article className="dash-card stat-card" key={label}><div className={`stat-icon ${color}`}><Icon size={21}/></div><div><span>{label}</span><strong>{value}</strong></div></article>)}</div>
}

function Card({ title, action, children, className='' }) {
  return <section className={`dash-card ${className}`}><div className="card-head"><h3>{title}</h3>{action&&<button>{action}</button>}</div>{children}</section>
}

function StudentDashboard({ active }) {
  if(active==='records') return <StudentAcademicHistory/>
  const cards=[[ 'NEIN','NEIN-KE-240184',Fingerprint,'blue'],['Current Level','Secondary School',GraduationCap,'gold'],['Registered Institution','Nairobi High School',Building2,'green'],['Verified Credentials','12',Award,'purple']]
  if(active!=='overview') return <div className="dashboard-page"><PageTitle label={navItems.student.find(x=>x[0]===active)?.[1]}/><Card title={navItems.student.find(x=>x[0]===active)?.[1]}><EmptyFeature active={active}/></Card></div>
  const performance=[{m:'Jan',v:76},{m:'Feb',v:81},{m:'Mar',v:79},{m:'Apr',v:84},{m:'May',v:87},{m:'Jun',v:91}]
  return <div className="dashboard-page"><PageTitle label="Overview" note="Monday, 7 December 2026"/><StatCards cards={cards}/>
    <div className="dashboard-grid"><Card title="Academic Performance" action="Last 6 months" className="wide"><ResponsiveContainer width="100%" height={220}><AreaChart data={performance}><defs><linearGradient id="score" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.25}/><stop offset="95%" stopColor="#1d4ed8" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="#edf1f7"/><XAxis dataKey="m"/><YAxis/><Tooltip/><Area type="monotone" dataKey="v" stroke="#1d4ed8" fill="url(#score)" strokeWidth={3}/></AreaChart></ResponsiveContainer></Card>
      <Card title="Digital Identity"><div className="digital-id"><QRCodeSVG value="NEIN-KE-240184" size={105}/><div><span>NEIN</span><b>NEIN-KE-240184</b><small><BadgeCheck size={14}/> Identity verified</small></div></div></Card></div>
    <div className="dashboard-grid thirds"><Card title="Academic Journey" className="two-span"><div className="mini-timeline">{journey.map(([n],i)=><div className={i<3?'done':i===3?'current':''} key={n}><span>{i<3?'✓':i+1}</span><b>{n}</b></div>)}</div></Card><Card title="Recent Activities"><div className="activity-list"><div><BadgeCheck/><span><b>Certificate verified</b><small>KCSE Certificate · 2 hours ago</small></span></div><div><Upload/><span><b>Transcript submitted</b><small>Nairobi High School · 3 days ago</small></span></div><div><UserCheck/><span><b>Profile identity updated</b><small>12 November 2026</small></span></div></div></Card></div>
  </div>
}

function StudentAcademicHistory() {
  const [state,setState]=useState({records:[],loading:true,error:''})
  useEffect(()=>{
    let cancelled=false
    authApi.studentAcademicRecords()
      .then(response=>{if(!cancelled)setState({records:response.records,loading:false,error:''})})
      .catch(error=>{if(!cancelled)setState({records:[],loading:false,error:error.message||'Academic history could not be loaded.'})})
    return ()=>{cancelled=true}
  },[])
  return <div className="dashboard-page"><PageTitle label="Academic Records"/><Card title="My Academic History">
    {state.loading&&<p role="status">Loading academic records...</p>}
    {state.error&&<div className="form-error" role="alert">{state.error}</div>}
    {!state.loading&&!state.error&&state.records.length===0&&<div className="empty-result"><BookOpen/><p>No academic records are available yet.</p></div>}
    {!state.loading&&!state.error&&state.records.length>0&&<div className="simple-table"><div className="table-row head"><span>Subject</span><span>Institution</span><span>Year</span><span>Grade / performance</span></div>{state.records.map(record=><div className="table-row" key={record.id}><span>{record.subject||record.title}</span><span>{record.institution?.name||'Institution'}</span><span>{record.year}</span><span>{[record.grade,record.performance].filter(Boolean).join(' · ')||'Pending'}</span></div>)}</div>}
  </Card></div>
}

function TeacherDashboard({ active }) {
  const { user } = useAuth()
  const label = active === 'overview' ? 'Teacher Workspace' : 'Academic Records'
  return <div className="dashboard-page"><PageTitle label={label}/><Card title={label}>
    <div className="empty-result"><GraduationCap/><h3>{user?.teacher?.institution?.name || 'Teacher account'}</h3>
      <p>Your teacher account is active. Institution-scoped academic tools will be available as those workflows are implemented.</p></div>
  </Card></div>
}

function PageTitle({ label,note }) { return <div className="page-title"><div><h1>{label}</h1>{note&&<p>{note}</p>}</div><button className="btn btn-primary"><Download size={16}/> Export Report</button></div>}

function EmptyFeature({ active }) {
  const [modal,setModal]=useState(false)
  if(active==='certificates'||active==='records'||active==='wallet'||active==='identity'||active==='profile'||active==='journey'||active==='requests'||active==='settings') return <div className="section-content">
    {active==='wallet'&&<div className="wallet-grid">{['KCSE Certificate','Secondary Transcript','Identity Credential'].map((x,i)=><div className="wallet-card" key={x}><Award/><b>{x}</b><small>Verified · 2026</small><QRCodeSVG value={x} size={54}/></div>)}</div>}
    {active==='identity'&&<div className="digital-id large"><QRCodeSVG value="NEIN-KE-240184" size={150}/><div><span>NATIONAL EDUCATION IDENTITY NUMBER</span><h2>NEIN-KE-240184</h2><p>Amina Njeri · Nairobi High School</p><b className="verified-pill"><BadgeCheck size={14}/> VERIFIED</b></div></div>}
    {active==='journey'&&<div className="mini-timeline large-timeline">{journey.map(([n,d],i)=><div className={i<3?'done':i===3?'current':''} key={n}><span>{i<3?'✓':i+1}</span><b>{n}</b><small>{d}</small></div>)}</div>}
    {['certificates','records','profile','requests','settings'].includes(active)&&<div className="simple-table"><div className="table-row head"><span>Item</span><span>Details</span><span>Status</span><span>Action</span></div>{studentRows.slice(0,3).map((r,i)=><div className="table-row" key={r.name}><span>{active==='profile'?r.name:['KCSE Certificate','Form 4 Transcript','Identity Letter'][i]}</span><span>{active==='profile'?r.id:r.institution}</span><span><em className="status verified">VERIFIED</em></span><span><button className="icon-btn" onClick={()=>setModal(true)}><Eye size={16}/></button></span></div>)}</div>}
    {modal&&<Modal title="Record Details" onClose={()=>setModal(false)}><p>This is a demonstration record. It contains no real learner or credential data.</p><button className="btn btn-primary" onClick={()=>setModal(false)}>Close</button></Modal>}
  </div>
  return null
}

function InstitutionDashboard({ active }) {
  if(active==='overview') {
  const cards=[['Total Learners','3,842',Users,'blue'],['New Admissions','126',UserCheck,'green'],['Verified Students','3,516',BadgeCheck,'gold'],['Certificates Issued','1,208',Award,'purple']]
  const trend=[{m:'Jan',a:320},{m:'Feb',a:390},{m:'Mar',a:365},{m:'Apr',a:480},{m:'May',a:510},{m:'Jun',a:590}]
  return <div className="dashboard-page"><PageTitle label="Institution Overview" note="Nairobi High School"/><StatCards cards={cards}/><div className="dashboard-grid"><Card title="Recent Student Registrations" action="View Directory" className="wide"><StudentTable/></Card><Card title="Admission Trend"><ResponsiveContainer width="100%" height={220}><BarChart data={trend}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="m"/><YAxis/><Tooltip/><Bar dataKey="a" fill="#1d4ed8" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></Card></div></div>
  } return <InstitutionSecondary active={active}/>
}

function StudentTable() {
  const [query,setQuery]=useState(''); const [modal,setModal]=useState(false)
  const rows=studentRows.filter(r=>r.name.toLowerCase().includes(query.toLower())||r.id.toLower().includes(query.toLower()))
  return <><div className="table-tools"><div className="search-box"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search student or NEIN"/></div><button className="filter-btn">All Levels</button></div><div className="simple-table"><div className="table-row head"><span>Student</span><span>NEIN</span><span>Level</span><span>Status</span><span/></div>{rows.map(r=><div className="table-row" key={r.id}><span><b>{r.name}</b></span><span>{r.id}</span><span>{r.level}</span><span><em className={`status ${r.status==='Verified'?'verified':'pending'}`}>{r.status}</em></span><span><button className="icon-btn" onClick={()=>setModal(r)}><Eye size={16}/></button></span></div>)}</div>{modal&&<Modal title="Student Record" onClose={()=>setModal(false)}><p><b>{modal.name}</b></p><p>{modal.id} · {modal.institution}</p><button className="btn btn-primary" onClick={()=>setModal(false)}>Close</button></Modal>}</>
}

function InstitutionSecondary({active}) {
  const [modal,setModal]=useState(false)
  const title=navItems.institution.find(x=>x[0]===active)?.[1]||'Institution Page'
  return <div className="dashboard-page"><PageTitle label={title}/><Card title={title} action={active==='register'?'+ Register Student':undefined}>{active==='students'?<StudentTable/>:<div className="section-content"><div className="feature-actions">{['Create academic record','Issue certificate','Submit transfer request','View verification requests'].map(x=><button key={x} onClick={()=>setModal(x)}><FileCheck2/> {x}</button>)}</div><p className="demo-note">This interface demonstrates the workflow using fictional school records.</p></div>}</Card>{modal&&<Modal title={modal} onClose={()=>setModal(false)}><p>Complete the form in a future backend-enabled version of ELIMU TRACE.</p><button className="btn btn-primary" onClick={()=>setModal(false)}>Done</button></Modal>}</div>
}

function EmployerDashboard({ active }) {
  const [nein,setNein]=useState('NEIN-KE-240184')
  const [credentialId,setCredentialId]=useState('')
  const [result,setResult]=useState(null)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  const [modal,setModal]=useState(false)
  async function verify(){
    setError('')
    setResult(null)
    setLoading(true)
    try {
      const response=await authApi.requestVerification(nein,credentialId)
      setResult(response.request)
    } catch (err) {
      setError(err.message||'The verification request could not be submitted.')
    } finally { setLoading(false) }
  }
  if(active!=='verify'&&active!=='overview') return <div className="dashboard-page"><PageTitle label={navItems.employer.find(x=>x[0]===active)?.[1]}/><Card title={navItems.employer.find(x=>x[0]===active)?.[1]}><div className="simple-table"><div className="table-row head"><span>Applicant</span><span>NEIN</span><span>Credential</span><span>Status</span></div>{studentRows.slice(0,3).map(r=><div className="table-row" key={r.id}><span>{r.name}</span><span>{r.id}</span><span>CERT-{r.level.toUpperCase()}-0418</span><span><em className={`status ${r.status==='Verified'?'verified':'pending'}`}>{r.status==='Verified'?'VERIFIED':'PENDING CONSENT'}</em></span></div>)}</div></Card></div>
  return <div className="dashboard-page"><PageTitle label={active==='overview'?'Employer Overview':'Verify Academic Credentials'} note={active==='overview'?'Organization portal summary':'Search a learner or scan a credential QR code'}/>
    {active==='overview'&&<StatCards cards={[['Credentials Checked','1,842',ShieldCheck,'blue'],['Verified','1,624',BadgeCheck,'green'],['Pending Consent','138',Activity,'gold'],['Invalid','80',X,'purple']]}/>}
    {active==='verify'?<div className="verify-layout"><Card title="Credential Lookup" className="verify-form"><label>NEIN</label><div className="input-search"><Fingerprint/><input value={nein} onChange={e=>setNein(e.target.value)} placeholder="NEIN-KE-XXXXXX"/></div><label>Credential ID (optional)</label><input value={credentialId} onChange={e=>setCredentialId(e.target.value)} placeholder="CERT-XXXXXXXX-XXXX"/><div className="qr-zone" onClick={()=>setModal(true)}><div><Search/></div><b>Scan credential QR code</b><small>QR scanning is not configured in this environment.</small></div>{error&&<div className="form-error" role="alert">{error}</div>}<button className="btn btn-primary full" onClick={verify} disabled={loading}>{loading?'Submitting request...':'Request Verification'}</button></Card>{result?<Card title="Verification Request" className="result-card"><div className="verified-banner"><Activity/><div><b>Pending learner consent</b><small>Request submitted successfully</small></div></div><dl><div><dt>Request ID</dt><dd>{result.id}</dd></div><div><dt>Student record</dt><dd>{result.studentId}</dd></div><div><dt>Credential ID</dt><dd>{result.credentialId||'General academic verification'}</dd></div><div><dt>Status</dt><dd>{result.status}</dd></div><div><dt>Submitted</dt><dd>{new Date(result.createdAt).toLocaleString()}</dd></div></dl></Card>:<Card title="Verification Status"><div className="empty-result"><ShieldCheck/><h3>Ready to request verification</h3><p>A request is sent to the learner for consent before any academic details are disclosed.</p></div></Card>}</div>:<Card title="Recent Verification Activity"><div className="simple-table"><div className="table-row head"><span>Applicant</span><span>Credential</span><span>Status</span><span>Date</span></div>{studentRows.slice(0,3).map(r=><div className="table-row" key={r.id}><span>{r.name}</span><span>CERT-{r.level}-0418</span><span><em className="status verified">VERIFIED</em></span><span>7 Dec 2026</span></div>)}</div></Card>}
    {modal&&<Modal title="QR Scanner" onClose={()=>setModal(false)}><div className="scanner"><QRCodeSVG value="ELIMU:CERT-KCSE-2025-0418" size={160}/><span/><p>Position the QR code inside the frame</p></div><button className="btn btn-primary" onClick={()=>{setModal(false);verify()}}>Use Demonstration QR</button></Modal>}
  </div>
}

function AdminDashboard({active}) {
  const [filter,setFilter]=useState('All')
  if(active==='ghost') return <GhostLearner filter={filter} setFilter={setFilter}/>
  if(active==='overview') { const cards=[['Total Learners','25,842',Users,'blue'],['Registered Institutions','350',Landmark,'green'],['Verified Credentials','18,018',Award,'gold'],['Suspected Duplicates','47',UserCheck,'purple']]
  const data=[{m:'Jan',v:2200},{m:'Feb',v:2600},{m:'Mar',v:2480},{m:'Apr',v:3100},{m:'May',v:3400},{m:'Jun',v:3850}]
  return <div className="dashboard-page"><PageTitle label="System Overview" note="National education network"/><StatCards cards={cards}/><div className="dashboard-grid"><Card title="Registration Statistics" action="2026" className="wide"><ResponsiveContainer width="100%" height={220}><LineChart data={data}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="m"/><YAxis/><Tooltip/><Line type="monotone" dataKey="v" stroke="#1d4ed8" strokeWidth={3}/></LineChart></ResponsiveContainer></Card><Card title="Verification Health"><div className="health-score"><div><strong>98%</strong><span>Accuracy</span></div></div></Card></div><div className="dashboard-grid thirds"><Card title="Recent System Activities" className="two-span"><div className="activity-list"><div><Landmark/><span><b>Institution approved</b><small>Coast Technical College · 18 min ago</small></span></div><div><Award/><span><b>Credential batch issued</b><small>1,240 certificates · 1 hour ago</small></span></div><div><ShieldCheck/><span><b>Verification completed</b><small>Employer request · 3 hours ago</small></span></div></div></Card><Card title="Risk Alerts"><div className="risk-list"><b>47</b><span>records require review</span><button onClick={()=>{}}>Open review queue</button></div></Card></div></div>
  }
  const title=navItems.admin.find(x=>x[0]===active)?.[1]||'Administration'
  return <div className="dashboard-page"><PageTitle label={title}/><Card title={title}><div className="admin-table"><div className="simple-table"><div className="table-row head"><span>System record</span><span>Owner</span><span>Last updated</span><span>Status</span></div>{studentRows.map(r=><div className="table-row" key={r.id}><span>{r.name}</span><span>{r.institution}</span><span>7 Dec 2026</span><span><em className="status verified">ACTIVE</em></span></div>)}</div></div></Card></div>
}

function GhostLearner({filter,setFilter}) {
  const [query,setQuery]=useState(''); const [modal,setModal]=useState(null)
  const rows=[
    {name:'Amina Njeri',nein:'NEIN-KE-240184',institution:'Nairobi High School',dob:'12 Mar 2010',duplicate:'NEIN-KE-240501',risk:'High'},
    {name:'Daniel Otieno',nein:'NEIN-KE-240192',institution:'Kenya Technical University',dob:'28 Aug 2002',duplicate:'NEIN-KE-240612',risk:'Medium'},
    {name:'Faith Kamau',nein:'NEIN-KE-240205',institution:'Green Valley Academy',dob:'05 Jan 2012',duplicate:'NEIN-KE-240730',risk:'Low'},
  ].filter(r=>(filter==='All'||r.risk===filter)&&r.name.toLower().includes(query.toLower()))
  return <div className="dashboard-page"><PageTitle label="Ghost Learner Detection" note="Potential duplicate review — no automatic fraud classification"/><Card title="Potential Duplicate Records"><div className="table-tools"><div className="search-box"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name or NEIN"/></div><select value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>High</option><option>Medium</option><option>Low</option></select></div><div className="simple-table ghost-table"><div className="table-row head"><span>Student Name</span><span>NEIN</span><span>Institution</span><span>Date of Birth</span><span>Potential Duplicate</span><span>Risk Status</span><span/></div>{rows.map(r=><div className="table-row" key={r.nein}><span><b>{r.name}</b></span><span>{r.nein}</span><span>{r.institution}</span><span>{r.dob}</span><span>{r.duplicate}</span><span><em className={`status ${r.risk==='High'?'pending':'verified'}`}>{r.risk} Risk</em></span><span><button className="icon-btn" onClick={()=>setModal(r)}><Eye size={16}/></button></span></div>)}</div></Card>{modal&&<Modal title="Potential Duplicate Details" onClose={()=>setModal(null)}><p><b>{modal.name}</b></p><p>NEIN: {modal.nein}</p><p>Potential duplicate: {modal.duplicate}</p><p>Review required. A matching name or record does not prove fraud.</p><button className="btn btn-primary" onClick={()=>setModal(null)}>Mark for Review</button></Modal>}</div>
}

function CredentialVerification() {
  const [id,setId]=useState('')
  const [hash,setHash]=useState('')
  const [result,setResult]=useState(null)
  function verify(e){e.preventDefault(); setResult({holder:'Amina Njeri',institution:'Nairobi High School',qualification:'Kenya Certificate of Secondary Education',date:'18 November 2025',hash:hash||'0x7ac4...91f8',credential:id||'CERT-KCSE-2025-0418'})}
  return <PublicLayout><main className="verify-public"><div className="verify-public-head"><span>CREDENTIAL VERIFICATION</span><h1>Verify Academic Credentials</h1><p>Enter credential details or upload a document for a simulated verification result.</p></div><div className="public-verify-grid"><form className="dash-card verification-form" onSubmit={verify}><h3>Credential details</h3><label>Enter credential ID</label><input value={id} onChange={e=>setId(e.target.value)} placeholder="CERT-XXXXXXXX-XXXX"/><label>Enter document hash</label><input value={hash} onChange={e=>setHash(e.target.value)} placeholder="0x..."/><label className="upload-box"><Upload/><b>Upload certificate</b><small>PDF, JPG or PNG · Demo only</small><input type="file" accept=".pdf,.jpg,.jpeg,.png"/></label><button className="btn btn-primary full" type="submit">Verify Credential</button></form>
      {result?<Card title="Verification Result" className="credential-result"><div className="verified-banner"><BadgeCheck/><div><b>VERIFIED</b><small>Simulated blockchain result</small></div></div><dl><div><dt>Certificate holder</dt><dd>{result.holder}</dd></div><div><dt>Institution</dt><dd>{result.institution}</dd></div><div><dt>Qualification</dt><dd>{result.qualification}</dd></div><div><dt>Date issued</dt><dd>{result.date}</dd></div><div><dt>Document hash</dt><dd>{result.hash}</dd></div><div><dt>Credential ID</dt><dd>{result.credential}</dd></div></dl><div className="blockchain-note"><ShieldCheck/><span><b>Simulated verification record</b><small>This demo does not use a real blockchain, IPFS or cryptographic validation.</small></span></div></Card>:<Card title="Verification Result"><div className="empty-result"><Fingerprint/><h3>Waiting for verification</h3><p>Submit a credential ID to display a sample result.</p></div></Card>}</div></main><Footer/></PublicLayout>
}

function Modal({title,onClose,children}) {
  return <div className="modal-backdrop" role="dialog" aria-modal="true"><div className="modal"><div className="modal-head"><h3>{title}</h3><button onClick={onClose}><X size={18}/></button></div><div className="modal-body">{children}</div></div></div>
}

function NotFound(){return <PublicLayout><div className="not-found"><h1>404</h1><p>This page could not be found.</p><Link className="btn btn-primary" to="/">Return Home</Link></div></PublicLayout>}

export default function App(){
  return <HashRouter><Routes>
    <Route path="/" element={<Home/>}/>
    <Route path="/login" element={<Login/>}/>
    <Route path="/forgot-password" element={<ForgotPassword/>}/>
    <Route path="/reset-password" element={<ResetPassword/>}/>
    <Route path="/register" element={<Register/>}/>
    <Route path="/verify" element={<CredentialVerification/>}/>
    <Route path="/student" element={<ProtectedRoute role="STUDENT"><DashboardLayout role="student"/></ProtectedRoute>}/>
    <Route path="/institution" element={<ProtectedRoute role="INSTITUTION"><DashboardLayout role="institution"/></ProtectedRoute>}/>
    <Route path="/teacher" element={<ProtectedRoute role="TEACHER"><DashboardLayout role="teacher"/></ProtectedRoute>}/>
    <Route path="/employer" element={<ProtectedRoute role="EMPLOYER"><DashboardLayout role="employer"/></ProtectedRoute>}/>
    <Route path="/admin" element={<ProtectedRoute role="ADMIN"><DashboardLayout role="admin"/></ProtectedRoute>}/>
    <Route path="*" element={<NotFound/>}/>
  </Routes></HashRouter>
}
