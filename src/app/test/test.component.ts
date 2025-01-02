import { Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-test',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './test.component.html',
  styleUrls: ['./test.component.scss'],
})
export class TestComponent implements OnInit {
  message: string = '';
  error: string = '';

  constructor(private http: HttpClient) {}

  ngOnInit() {
    this.fetchMessage();
  }

  fetchMessage() {
    this.http.get('http://localhost:3000/').subscribe({
      next: (response: any) => {
        this.message = response.hello;
      },
      error: (error) => {
        this.error = 'Error fetching message: ' + error.message;
      },
    });
  }
}
