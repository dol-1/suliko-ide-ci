// D270 actual installed stock BB Web/Desktop mock-only panel. No live Remote or navigation.
import {expect} from '@playwright/test';
export async function verifyInstalledRemoteMockStates(panel,lang) {
 const copy=lang==='en'?{
  offline:'Some devices are offline; status is informational only.',
  outcome:'Outcome unknown. Poll status later; never replay a write automatically.',
  online:'Demo Laptop — online',offlineDevice:'Demo Test Host — offline',
  loading:'Loading mock data…',error:'Unable to load demo data.'
 }:{
  offline:'ზოგი მოწყობილობა გამორთულია; სტატუსი მხოლოდ საინფორმაციოა.',
  outcome:'შედეგი უცნობია. გადაამოწმეთ სტატუსი მოგვიანებით; ჩაწერის ოპერაცია ავტომატურად არ გაიმეოროთ.',
  online:'Demo Laptop — ჩართულია',offlineDevice:'Demo Test Host — გამორთულია',
  loading:'იტვირთება სატესტო მონაცემები…',error:'სატესტო მონაცემები ვერ ჩაიტვირთა.'
 };
 for(const value of [copy.offline,copy.outcome,copy.online,copy.offlineDevice]){
   await expect(panel.getByText(value,{exact:true})).toBeVisible({timeout:15000});
 }
 await expect(panel.getByText(copy.loading,{exact:true})).toHaveCount(0);
 await expect(panel.getByText(copy.error,{exact:true})).toHaveCount(0);
 await expect(panel.getByRole('link')).toHaveCount(1);
 await expect(panel.getByRole('link')).toHaveAttribute('href','https://remote.example.invalid/approvals/demo-approval-1');
 await expect(panel.getByRole('button',{name:/approve|დამტკიც|execute|run command/i})).toHaveCount(0);
 console.log('D270_INSTALLED_MOCK_OFFLINE_UNKNOWN_NO_WRITE=PASS '+(lang==='en'?'en':'ka'));
}
